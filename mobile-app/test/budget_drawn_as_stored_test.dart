// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw A2, BUDGET-EXACT (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»: money is never guessed, and amounts keep their halalas). The
// budget a customer states on a project is stored as `numeric(12,2)`, and `formatAmount` / `formatRiyals` round it to the riyal, so a stored 1000.50 said
// «1,001» and a stored 0.40 said «0». Every place that draws a stored budget draws it as stored, through `priceFigureOf` (inside a range, where the unit is
// said once) or `priceLabelOf`: a whole budget exactly as it always read («300,000»), a budget with halalas WITH them («1,000.50», «0.40»). The verdict of an
// offer against the ceiling («أعلى من الميزانية بـ …») takes the excess in whole halalas, so 1000.50 over a ceiling of 1000 says «0.50 ريال», never «1 ريال».
//
// What each row asserts is what is DRAWN (found in the whole tree), or the sentence a pure function builds, written out here by hand from the rule and never
// read back from the code under test. The «1,001» a rounded 1000.50 would say is nowhere in view.
//
// Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are short).
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/chat/chat_card.dart' show chatPrice;
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/request/budget_chip.dart';

import 'dart_code_lines.dart';

AskedService _row({num min = 0, num max = 0}) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cb01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': 'ترميم حمامين في شقة مسكونة مع تغيير السباكة', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'services': <String>['سباك', 'مبلط'], 'posterFirstName': 'سلطان', 'budgetMin': min, 'budgetMax': max,
    });

ServiceApplication _offerAt(num price) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorName': 'مقاول', 'status': 'pending', 'price': price, 'durationDays': 31,
      'message': 'رسالتي للعميل', 'date': '2026-11-19T09:00:00.000Z',
    });

Future<void> _pumpWidget(WidgetTester tester, Widget child) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>(
          create: (_) => UsersCubit(),
          child: Scaffold(body: SingleChildScrollView(child: Center(child: SizedBox(width: 400, child: child)))),
        ),
      ),
    ),
  ));
  await tester.pump();
  expect(tester.takeException(), isNull);
}

/// The project card on the board's own layouts: a vertical list for the full card, a horizontal strip of 400 high for the compact one.
Future<void> _pumpCard(WidgetTester tester, AskedService row, {bool compact = false}) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>(
          create: (_) => UsersCubit(),
          child: Scaffold(
            body: compact
                ? SizedBox(
                    height: 400,
                    child: ListView(scrollDirection: Axis.horizontal, children: <Widget>[
                      ProjectCard(askedService: row, onTap: () {}, compact: true, width: 270.w),
                    ]),
                  )
                : ListView(children: <Widget>[ProjectCard(askedService: row, onTap: () {})]),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
  expect(tester.takeException(), isNull);
}

/// «1,001» (a stored 1000.50 rounded) is not on screen anywhere.
void _noRounding(String rounded) => expect(find.textContaining(rounded), findsNothing, reason: '$rounded is a stored amount rounded: never drawn');

String _verdict(AskedService s, num price) => budgetVerdictOf(s, price)!.label;

/// A rounding label, called or torn off.
final RegExp _rounding = RegExp(r'\b(formatRiyals|formatAmount)\b');

/// Every `path:line: text` in [text] whose CODE names a rounding label: the code is what `dartCodeLines` leaves (no comment, `//` or `/* … */`, wherever it
/// stands; no `import` / `export` statement up to its `;`, its `show` lists included; the code after that `;` on its line kept; a string never a comment).
List<String> _roundingLines(String path, String text) {
  final List<String> found = <String>[];
  final List<String> lines = text.split('\n');
  final List<String> code = dartCodeLines(text);
  expect(code.length, lines.length, reason: '$path: the code is read line for line');
  for (int i = 0; i < lines.length; i++) {
    if (_rounding.hasMatch(code[i])) found.add('$path:${i + 1}: ${lines[i].trim()}');
  }
  return found;
}

void main() {
  late bool wasGuest;
  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = true;
  });
  tearDown(() => isGuestUser = wasGuest);

  group('THE PIN: the two files that draw a budget hold no rounding label', () {
    test('B0 budget_chip.dart and project_card.dart name neither formatAmount nor formatRiyals outside a comment or an import (a call or a tear-off), and were read', () {
      for (final String path in <String>['lib/ui/widgets/request/budget_chip.dart', 'lib/ui/widgets/project_card.dart']) {
        final String text = File(path).readAsStringSync();
        expect(text.length, greaterThan(2000), reason: '$path was read');
        expect(text, contains('priceFigureOf('), reason: '$path draws its budget through the figure the offers use');
        expect(_roundingLines(path, text), isEmpty, reason: 'a stored budget is drawn through priceFigureOf / priceLabelOf, never rounded');
      }
    });

    test('B0b the pin fires: a rounding label planted after an import that ends in a trailing comment is named by file and line; a comment, an import and its show list are not', () {
      const String path = 'lib/ui/widgets/request/budget_chip.dart';
      final String planted = <String>[
        "import '../../project_plan/plan_widgets.dart' show formatRiyals; // the label",
        '// formatAmount(x) is what this said once',
        'final String a = priceLabelOf(budget);',
        'final String b = formatRiyals(budget);',
        "import '../project_plan/plan_widgets.dart'",
        '    show formatAmount, // a comment inside the show list does not end it',
        '        formatRiyals; // the end',
        'final String Function(num) c = formatAmount;',
      ].join('\n');
      expect(_roundingLines(path, planted), <String>[
        '$path:4: final String b = formatRiyals(budget);',
        '$path:8: final String Function(num) c = formatAmount;',
      ]);
      expect(_roundingLines(path, "import 'x.dart'; // why\nfinal String a = priceLabelOf(budget);"), isEmpty, reason: 'CONTROL: nothing planted');
    });

    test('B0c the re-check GRID: an import or export that ends with a comment of either kind, across lines or not, or a // or /* or ; in its path, still '
        'ends at its own `;`; the label planted after it (the next line, or after the `;` on its own line) is named, its show list and every comment are not', () {
      const String path = 'lib/ui/widgets/request/budget_chip.dart';
      final List<ScanShape> grid = scannerGrid();
      expect(grid.length, 97, reason: '2 keywords x 11 statement ends x 2 plants x 2 places, and 9 code-only shapes');
      for (final ScanShape s in grid) {
        final List<String> lines = s.text.split('\n');
        expect(_roundingLines(path, s.text), <String>[for (final int n in s.named) '$path:$n: ${lines[n - 1].trim()}'], reason: s.name);
      }
    });
  });

  group('THE CHIP\'S WORDS (BudgetChip.describe): a stored budget keeps its halalas, a whole one reads as always', () {
    test('B1 a range 1000.50 to 3000.50 says «من 1,000.50 إلى 3,000.50 ريال» (the unit once), a ceiling «حتى 1,000.50 ريال», a floor «من 1,000.50 ريال»', () {
      expect(BudgetChip.describe(_row(min: 1000.50, max: 3000.50)), 'من 1,000.50 إلى 3,000.50 ريال');
      expect(BudgetChip.describe(_row(max: 1000.50)), 'حتى 1,000.50 ريال');
      expect(BudgetChip.describe(_row(min: 1000.50)), 'من 1,000.50 ريال');
    });

    test('B1b a range with one whole bound keeps the whole one whole: «من 1,000 إلى 2,000.50 ريال» and «من 1,000.50 إلى 2,000 ريال»', () {
      expect(BudgetChip.describe(_row(min: 1000, max: 2000.50)), 'من 1,000 إلى 2,000.50 ريال');
      expect(BudgetChip.describe(_row(min: 1000.50, max: 2000)), 'من 1,000.50 إلى 2,000 ريال');
    });

    test('B1c 0.40 says «0.40», never «0»: a floor of 0.40, a ceiling of 0.40, a range 0.40 to 0.90', () {
      expect(BudgetChip.describe(_row(min: 0.40)), 'من 0.40 ريال');
      expect(BudgetChip.describe(_row(max: 0.40)), 'حتى 0.40 ريال');
      expect(BudgetChip.describe(_row(min: 0.40, max: 0.90)), 'من 0.40 إلى 0.90 ريال');
    });

    test('B1d CONTROL: a whole budget reads byte for byte as it did (300,000 to 500,000; 1,000; none says nothing)', () {
      expect(BudgetChip.describe(_row(min: 300000, max: 500000)), 'من 300,000 إلى 500,000 ريال');
      expect(BudgetChip.describe(_row(max: 500000)), 'حتى 500,000 ريال');
      expect(BudgetChip.describe(_row(min: 1000)), 'من 1,000 ريال');
      expect(BudgetChip.describe(_row(max: 1000.0)), 'حتى 1,000 ريال');
      expect(BudgetChip.describe(_row()), '');
    });

    test('B1e a chat\'s project card says the same words for the same budget (chatPrice reads BudgetChip.describe)', () {
      ChatAboutRequest about({num? min, num? max}) =>
          ChatAboutRequest(status: ChatAboutStatus.live, title: 'ترميم', mine: false, budgetMin: min, budgetMax: max);
      expect(chatPrice(about(min: 1000.50, max: 3000.50)), 'من 1,000.50 إلى 3,000.50 ريال');
      expect(chatPrice(about(min: 0.40)), 'من 0.40 ريال');
      expect(chatPrice(about(min: 300000, max: 500000)), 'من 300,000 إلى 500,000 ريال', reason: 'CONTROL: whole');
      expect(chatPrice(about()), '', reason: 'CONTROL: no budget');
    });
  });

  group('THE VERDICT (budgetVerdictOf): the excess over the ceiling is taken in whole halalas and drawn with them', () {
    test('V1 1000.50 over a ceiling of 1000 says «أعلى من الميزانية بـ 0.50 ريال», never «1 ريال»; 1500.25 over 1000 says «500.25 ريال»', () {
      expect(_verdict(_row(max: 1000), 1000.50), 'أعلى من الميزانية بـ 0.50 ريال');
      expect(_verdict(_row(max: 1000), 1500.25), 'أعلى من الميزانية بـ 500.25 ريال');
      expect(_verdict(_row(min: 500, max: 1000), 1000.05), 'أعلى من الميزانية بـ 0.05 ريال');
    });

    test('V1b a ceiling with halalas: 2000 over 1000.50 says «999.50 ريال», and 1000.60 over it says «0.10 ريال»', () {
      expect(_verdict(_row(max: 1000.50), 2000), 'أعلى من الميزانية بـ 999.50 ريال');
      expect(_verdict(_row(max: 1000.50), 1000.60), 'أعلى من الميزانية بـ 0.10 ريال');
    });

    test('V1c CONTROL, whole amounts: 1001 over 1000 says «بـ 1 ريال», 6000 over 1000 says «بـ 5,000 ريال», 45000 over 40000 says «بـ 5,000 ريال»', () {
      expect(_verdict(_row(max: 1000), 1001), 'أعلى من الميزانية بـ 1 ريال');
      expect(_verdict(_row(max: 1000), 6000), 'أعلى من الميزانية بـ 5,000 ريال');
      expect(_verdict(_row(min: 30000, max: 40000), 45000), 'أعلى من الميزانية بـ 5,000 ريال');
    });

    test('V1d the other verdicts are untouched: inside a budget with halalas says «ضمن الميزانية», under a floor says «أقل من الميزانية المحددة», no price or no budget says nothing', () {
      expect(_verdict(_row(min: 1000.50, max: 3000.50), 2000), 'ضمن الميزانية');
      expect(_verdict(_row(min: 1000.50, max: 3000.50), 3000.50), 'ضمن الميزانية');
      expect(_verdict(_row(min: 1000.50), 1000), 'أقل من الميزانية المحددة');
      expect(budgetVerdictOf(_row(max: 1000), 0), isNull);
      expect(budgetVerdictOf(_row(), 1000), isNull);
    });

    test('V1e the halalas are ROUNDED out of the double, never cut: 1024.36 over 1000 says «24.36 ريال» (not «24.35»), 11.03 over a ceiling of 10.03 says «بـ 1 ريال» (not «1.01»)', () {
      expect(1024.36 * 100, lessThan(102436), reason: 'on doubles 1024.36 is 102435.99999999999 halalas: cutting it reads 102435');
      expect(10.03 * 100, lessThan(1003), reason: 'on doubles 10.03 is 1002.9999999999999 halalas: cutting the CEILING reads 1002 and adds a halala to the excess');
      expect(_verdict(_row(max: 1000), 1024.36), 'أعلى من الميزانية بـ 24.36 ريال');
      expect(_verdict(_row(max: 1000), 1024.85), 'أعلى من الميزانية بـ 24.85 ريال', reason: '1024.85 is 102484.99999999999 halalas');
      expect(_verdict(_row(max: 10.03), 11.03), 'أعلى من الميزانية بـ 1 ريال');
      expect(_verdict(_row(max: 5.03), 10.03), 'أعلى من الميزانية بـ 5 ريال', reason: '10.03 less 5.03 is exactly 5, where cutting both reads 4.99');
      expect(_verdict(_row(max: 1000), 1001), 'أعلى من الميزانية بـ 1 ريال', reason: 'CONTROL: whole amounts');
    });
  });

  group('THE PROJECT CARD\'S PRICE (projectCardPrice, projectPriceSentence): the same figures, the unit once', () {
    test('P1 1000.50 to 3000.50: «من 1,000.50» over «إلى 3,000.50»; the sentence «من 1,000.50 إلى 3,000.50 ريال»', () {
      expect(projectCardPrice(_row(min: 1000.50, max: 3000.50)), <ProjectPriceLine>[(word: 'من', figure: '1,000.50'), (word: 'إلى', figure: '3,000.50')]);
      expect(projectPriceSentence(_row(min: 1000.50, max: 3000.50)), 'من 1,000.50 إلى 3,000.50 ريال');
    });

    test('P1b a ceiling 1000.50 «حتى 1,000.50», a floor 0.40 «من 0.40» (never «من 0»), the same halala amount on both bounds is one amount «1,000.50»', () {
      expect(projectCardPrice(_row(max: 1000.50)), <ProjectPriceLine>[(word: 'حتى', figure: '1,000.50')]);
      expect(projectCardPrice(_row(min: 0.40)), <ProjectPriceLine>[(word: 'من', figure: '0.40')]);
      expect(projectCardPrice(_row(min: 1000.50, max: 1000.50)), <ProjectPriceLine>[(word: '', figure: '1,000.50')]);
      expect(projectPriceSentence(_row(max: 1000.50)), 'حتى 1,000.50 ريال');
      expect(projectPriceSentence(_row(min: 0.40)), 'من 0.40 ريال');
      expect(projectPriceSentence(_row(min: 1000.50, max: 1000.50)), '1,000.50 ريال');
    });

    test('P1c CONTROL: a whole budget is byte for byte today\'s (20,000 to 40,000; «حتى 15,000»; «80,000»; one amount 50,000; none is null)', () {
      expect(projectCardPrice(_row(min: 20000, max: 40000)), <ProjectPriceLine>[(word: 'من', figure: '20,000'), (word: 'إلى', figure: '40,000')]);
      expect(projectCardPrice(_row(max: 15000)), <ProjectPriceLine>[(word: 'حتى', figure: '15,000')]);
      expect(projectCardPrice(_row(min: 80000)), <ProjectPriceLine>[(word: 'من', figure: '80,000')]);
      expect(projectCardPrice(_row(min: 50000, max: 50000)), <ProjectPriceLine>[(word: '', figure: '50,000')]);
      expect(projectCardPrice(_row()), isNull);
      expect(projectPriceSentence(_row(min: 20000, max: 40000)), 'من 20,000 إلى 40,000 ريال');
      expect(projectPriceSentence(_row(max: 15000)), 'حتى 15,000 ريال');
    });
  });

  group('ON SCREEN: what is drawn says the halalas, and «1,001» is nowhere', () {
    testWidgets('W1 the budget chip: «من 1,000.50 إلى 3,000.50 ريال», in its compact size too; 0.40 says «من 0.40 ريال»; CONTROL: whole says «من 300,000 إلى 500,000 ريال»',
        (WidgetTester tester) async {
      await _pumpWidget(tester, BudgetChip(askedService: _row(min: 1000.50, max: 3000.50)));
      expect(find.text('من 1,000.50 إلى 3,000.50 ريال'), findsOneWidget);
      _noRounding('1,001');
      _noRounding('3,001');
      await _pumpWidget(tester, BudgetChip(askedService: _row(min: 1000.50, max: 3000.50), compact: true));
      expect(find.text('من 1,000.50 إلى 3,000.50 ريال'), findsOneWidget);
      await _pumpWidget(tester, BudgetChip(askedService: _row(min: 0.40)));
      expect(find.text('من 0.40 ريال'), findsOneWidget);
      expect(find.textContaining('من 0 ريال'), findsNothing, reason: '0.40 is not «0»');
      await _pumpWidget(tester, BudgetChip(askedService: _row(min: 300000, max: 500000)));
      expect(find.text('من 300,000 إلى 500,000 ريال'), findsOneWidget);
      expect(find.textContaining('.'), findsNothing, reason: 'a whole budget draws no decimal');
    });

    testWidgets('W2 the verdict on an offer card: 1000.50 over a ceiling of 1000 draws «أعلى من الميزانية بـ 0.50 ريال» and «1 ريال» is nowhere; CONTROL: 6000 draws «بـ 5,000 ريال»',
        (WidgetTester tester) async {
      await _pumpWidget(tester, BudgetVerdict(askedService: _row(max: 1000), application: _offerAt(1000.50)));
      expect(find.text('أعلى من الميزانية بـ 0.50 ريال'), findsOneWidget);
      _noRounding('بـ 1 ريال');
      await _pumpWidget(tester, BudgetVerdict(askedService: _row(max: 1000), application: _offerAt(6000)));
      expect(find.text('أعلى من الميزانية بـ 5,000 ريال'), findsOneWidget);
      await _pumpWidget(tester, BudgetVerdictPill(verdict: budgetVerdictOf(_row(max: 1000.50), 2000)!));
      expect(find.text('أعلى من الميزانية بـ 999.50 ريال'), findsOneWidget);
    });

    testWidgets('W3 the project card\'s price box: «1,000.50» over «3,000.50 ريال» (compact too); a floor of 0.40 draws «0.40», never «0»; CONTROL: 20,000 and 40,000',
        (WidgetTester tester) async {
      Finder figure(int i) => find.byKey(ValueKey<String>('projectCardPriceFigure$i'));
      String said(int i) => tester.widget<Text>(figure(i)).data!;
      for (final bool compact in <bool>[false, true]) {
        await _pumpCard(tester, _row(min: 1000.50, max: 3000.50), compact: compact);
        expect(said(0), '1,000.50', reason: 'compact=$compact');
        expect(said(1), '3,000.50', reason: 'compact=$compact');
        _noRounding('1,001');
        _noRounding('3,001');
      }
      await _pumpCard(tester, _row(min: 0.40));
      expect(said(0), '0.40');
      expect(find.text('0'), findsNothing);
      await _pumpCard(tester, _row(min: 20000, max: 40000));
      expect(said(0), '20,000');
      expect(said(1), '40,000');
    });
  });
}
