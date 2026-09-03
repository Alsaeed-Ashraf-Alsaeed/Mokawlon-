import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/build_cost.dart';
import 'package:real_state/ui/widgets/home/cost_estimator_card.dart';

/// Covers the card that now opens the home feed.
///
/// It matters more than its size suggests: it is the only thing above the fold
/// that the user operates rather than scrolls past, and it is the app's
/// substantive answer to the Guideline 4.2.2 rejection. A card that silently
/// stopped computing would put the feed back to opening on carousels.
Widget _host(Widget child) {
  return ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (_, __) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: SingleChildScrollView(child: child),
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('shows no figure until an area is typed', (WidgetTester t) async {
    await t.pumpWidget(_host(CostEstimatorCard(onOpenFull: () {})));
    await t.pumpAndSettle();

    // The result band collapses to nothing rather than reserving whitespace:
    // the fold is the scarce thing on this screen.
    expect(find.textContaining('ريال'), findsNothing);
    expect(find.text('احسب تكلفة بنائك'), findsOneWidget);
  });

  testWidgets('typing an area produces a range on the card',
      (WidgetTester t) async {
    await t.pumpWidget(_host(CostEstimatorCard(onOpenFull: () {})));
    await t.pumpAndSettle();

    await t.enterText(find.byType(TextField), '200');
    await t.pumpAndSettle();

    // Turnkey, one floor, national-average region — the card's defaults.
    final BuildCostEstimate expected = BuildCostCalculator.estimate(
      areaPerFloor: 200,
      floors: 1,
      stage: BuildStage.turnkey,
      region: CostRegion.other,
    )!;

    expect(
      find.text('${BuildCostCalculator.formatSar(expected.low)} — '
          '${BuildCostCalculator.formatSar(expected.high)} ريال'),
      findsOneWidget,
    );
  });

  testWidgets('changing the stage re-computes without retyping',
      (WidgetTester t) async {
    await t.pumpWidget(_host(CostEstimatorCard(onOpenFull: () {})));
    await t.pumpAndSettle();

    await t.enterText(find.byType(TextField), '200');
    await t.pumpAndSettle();

    await t.tap(find.text(BuildStage.structuralWithMaterials.labelAr));
    await t.pumpAndSettle();

    final BuildCostEstimate shell = BuildCostCalculator.estimate(
      areaPerFloor: 200,
      floors: 1,
      stage: BuildStage.structuralWithMaterials,
      region: CostRegion.other,
    )!;

    expect(
      find.text('${BuildCostCalculator.formatSar(shell.low)} — '
          '${BuildCostCalculator.formatSar(shell.high)} ريال'),
      findsOneWidget,
    );
  });

  testWidgets('an out-of-range area shows no figure rather than a wrong one',
      (WidgetTester t) async {
    await t.pumpWidget(_host(CostEstimatorCard(onOpenFull: () {})));
    await t.pumpAndSettle();

    // Below `BuildCostCalculator.minArea`. The calculator returns null and the
    // band stays collapsed; quoting a price for a 5 m² build would be worse
    // than quoting none.
    await t.enterText(find.byType(TextField), '5');
    await t.pumpAndSettle();

    expect(find.textContaining('ريال'), findsNothing);
  });

  testWidgets('"خيارات أكثر" hands off to the full estimator',
      (WidgetTester t) async {
    int opened = 0;
    await t.pumpWidget(_host(CostEstimatorCard(onOpenFull: () => opened++)));
    await t.pumpAndSettle();

    await t.tap(find.text('خيارات أكثر'));
    await t.pumpAndSettle();

    expect(opened, 1);
  });
}
