// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The plan editor says E2's two caps before it hands anything back (finder, E-1 L3): at most thirty
// milestones, and — where the schedule's store has the cap, the API (E-1 fix 2) — each at most
// 100,000,000. E2's validator refuses both with a generic 400 before the door could name them, and
// the editor's nine digits reach 999,999,999, so a cap the editor does not check is a sentence nobody
// sees. The controls: thirty milestones, and exactly 100,000,000, are handed back; and with no cap
// (Firestore's) a larger milestone is handed back as it always was.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/ui/pages/project_plan_editor_page.dart';

List<ProjectStage> _stages(int n, {num amount = 1000}) =>
    <ProjectStage>[for (int i = 1; i <= n; i++) ProjectStage(id: 's$i', title: 'مرحلة $i', amount: amount)];

/// Opens the editor on [initial], taps «حفظ الخطة», and answers what it handed back — `null` while
/// it is still open — beside whether it shows [sentence]. The sentence sits under the last row of a
/// lazy list, so the list is scrolled to its end before it is looked for.
Future<(List<ProjectStage>?, bool)> _save(WidgetTester tester, List<ProjectStage> initial, String sentence, {num? cap}) async {
  List<ProjectStage>? handedBack;
  // Unmounted first: pumped again, the same app would keep the route left open by the pump before.
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext context) => TextButton(
          onPressed: () async {
            handedBack = await Navigator.of(context).push<List<ProjectStage>>(
                MaterialPageRoute<List<ProjectStage>>(builder: (_) => ProjectPlanEditorPage(initialStages: initial, maxStageAmount: cap)));
          },
          child: const Text('open'),
        ),
      ),
    ),
  ));
  await tester.pump();
  await tester.tap(find.text('open'));
  await _frames(tester);
  await tester.tap(find.text('حفظ الخطة'));
  await _frames(tester);
  if (handedBack != null) return (handedBack, find.text(sentence).evaluate().isNotEmpty);
  try {
    // The page's own list is the first Scrollable in the tree; each text field below it has one of
    // its own, sideways.
    await tester.scrollUntilVisible(find.text(sentence), 400, scrollable: find.byType(Scrollable).first, maxScrolls: 100);
    return (null, true);
  } on StateError {
    return (null, false);
  }
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  testWidgets('THIRTY-ONE milestones are refused in the plan\'s words, and nothing is handed back; thirty are (the control)', (WidgetTester tester) async {
    final (List<ProjectStage>? over, bool said) = await _save(tester, _stages(31), kPlanTooManyStages);
    expect(<Object?>[over, said], <Object?>[null, true]);
    final (List<ProjectStage>? thirty, bool saidAgain) = await _save(tester, _stages(30), kPlanTooManyStages);
    expect(<Object?>[thirty?.length, saidAgain], <Object?>[30, false]);
  });

  testWidgets('ON THE API\'S CAP a milestone over 100,000,000 — which the nine-digit field allows — is refused in the plan\'s words; exactly 100,000,000 is handed back (the control)', (WidgetTester tester) async {
    final (List<ProjectStage>? over, bool said) = await _save(tester, _stages(2, amount: 100000001), kPlanStageAmountTooLarge, cap: ProjectStage.maxAmount);
    expect(<Object?>[over, said], <Object?>[null, true]);
    final (List<ProjectStage>? atCap, bool saidAgain) = await _save(tester, _stages(2, amount: 100000000), kPlanStageAmountTooLarge, cap: ProjectStage.maxAmount);
    expect(<Object?>[atCap?.map((ProjectStage s) => s.amount).toList(), saidAgain], <Object?>[<num>[100000000, 100000000], false]);
  });

  testWidgets('WITH NO CAP — Firestore\'s, where neither the rules nor the website cap an amount — the same milestone is handed back as it always was (finder, E-1 NEW-2)', (WidgetTester tester) async {
    final (List<ProjectStage>? kept, bool said) = await _save(tester, _stages(2, amount: 100000001), kPlanStageAmountTooLarge);
    expect(<Object?>[kept?.map((ProjectStage s) => s.amount).toList(), said], <Object?>[<num>[100000001, 100000001], false]);
  });
}
