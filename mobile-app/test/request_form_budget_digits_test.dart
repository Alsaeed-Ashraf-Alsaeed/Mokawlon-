// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROJECT FORM'S TWO BUDGET BOXES TAKE ARABIC DIGITS (goods AR-BUDGET; the owner, 4 Dec 2026, first-hand: «add arabic numbers everywhere» = every box where a number is TYPED accepts the Arabic-Indic
// ٠-٩ and the Persian ۰-۹ digits; input only, the display is unchanged; goods/catalogue/DECISIONS.md R74). `_budgetMin` («من») and `_budgetMax` («إلى») were each a `CustomField` with
// `FilteringTextInputFormatter.digitsOnly` alone, which is `RegExp(r'[0-9]')`: on an Arabic keyboard every keystroke was deleted, so a seller could not type a budget at all. Both now run `LatinDigitsFormatter` first.
// Driven as a seller drives it, through the real RequestFormPage on the phone's face (1080x2400 at 2.625): typed a digit at a time, pasted whole, then the draft the next step writes and the project «أنشر طلبك» hands
// the cubit. Every expectation is a literal from the owner's rule («١٢٣٤٥» is 12345), never the output of the folding function under test.
// NOT here: `digitsOnly` also drops a separator, so «10.5» is 105 and «4,5» is 45 (OPEN B20, planned after IN-4: the budget through IN-4's money reader). That is today's behaviour and is pinned below as such, so the day B20
// lands this file says so by going red on one row, not by passing over it.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _key = 'requestFormDraft|$_phone';

/// A whole bathroom project, every step answered, the two budgets EMPTY: what the form restores, so each test types its own.
String _draft() => jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': 'bathroom',
      'scope': ProjectScope.supplyAndInstall.name,
      'specs': <String, dynamic>{
        'bathroomCount': 2,
        'propertyKind': 'شقة',
        'propertyStatus': 'مسكون حالياً',
        'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
        'materialsBy': 'على المقاول بالكامل',
      },
      'city': 'الرياض',
      'locationUrl': '',
      'budgetMin': '',
      'budgetMax': '',
      'services': kProjectTypes['bathroom']!.trades.take(1).toList(),
      'isUrgent': false,
      'details': 'تجديد حمامين في شقة مسكونة بحي الملقا',
      'images': <dynamic>[],
      'inspiration': <dynamic>[],
    });

/// The publish succeeds, and is counted.
class _Users extends UsersCubit {
  final List<AskedService> published = <AskedService>[];

  @override
  Future uploadAskedService(AskedService askedService, BuildContext context) async {
    published.add(askedService);
  }
}

/// Every edit saved, as the cubit receives it.
class _Editor extends UsersCubit {
  final List<AskedService> saved = <AskedService>[];

  @override
  Future<bool> updateAskedServiceFromCubit(AskedService edited, BuildContext context) async {
    saved.add(edited);
    return true;
  }
}

/// One of the two boxes: the hint the box is found by, and the key its text has in the draft and in the body.
class _Box {
  const _Box(this.name, this.hint, this.draftKey, this.otherDraftKey, this.isMin);
  final String name, hint, draftKey, otherDraftKey;
  final bool isMin;

  num bodyOf(AskedService s) => isMin ? s.budgetMin : s.budgetMax;
  num otherBodyOf(AskedService s) => isMin ? s.budgetMax : s.budgetMin;
}

const List<_Box> _boxes = <_Box>[
  _Box('MIN «من»', 'من', 'budgetMin', 'budgetMax', true),
  _Box('MAX «إلى»', 'إلى', 'budgetMax', 'budgetMin', false),
];

AskedService _project() => AskedService(
      customerName: 'سلطان',
      customerImageUrl: '',
      customerPhone: _phone,
      serviceDetails: 'تجديد حمامين في شقة مسكونة بحي الملقا',
      date: DateTime.now().toString(),
      location: 'الرياض',
      status: AskedServiceStatus.open,
      services: kProjectTypes['bathroom']!.trades.take(1).toList(),
      projectType: 'bathroom',
      contractScope: ProjectScope.supplyAndInstall.name,
      budgetMin: 750000,
      budgetMax: 1500000,
      specs: <String, dynamic>{
        'bathroomCount': 2, 'propertyKind': 'شقة', 'propertyStatus': 'مسكون حالياً', 'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
      },
      apiId: 'p-1',
    );

Finder _boxFinder(_Box b) => find.descendant(
    of: find.byWidgetPredicate((Widget w) => w is CustomField && w.hint == b.hint, description: 'the budget box «${b.hint}»'),
    matching: find.byType(TextField));

String _shown(WidgetTester tester, _Box b) => tester.widget<TextField>(_boxFinder(b)).controller!.text;

/// A digit at a time, as a keyboard sends them: each one is the text so far plus the key, through the platform's own channel, so the field's formatters run on every keystroke.
Future<void> _type(WidgetTester tester, _Box b, String keys) async {
  final Finder box = _boxFinder(b);
  await tester.ensureVisible(box);
  await tester.pump();
  await tester.showKeyboard(box);
  for (final int rune in keys.runes) {
    final String next = tester.widget<TextField>(box).controller!.text + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// A paste: the whole text arrives at once, replacing what the box held.
Future<void> _paste(WidgetTester tester, _Box b, String text) async {
  await tester.ensureVisible(_boxFinder(b));
  await tester.pump();
  await tester.enterText(_boxFinder(b), text);
  await tester.pump();
}

void main() {
  late String? wasPhone;
  setUp(() {
    wasPhone = userPhone;
    userPhone = _phone;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  Future<void> pumpForm(WidgetTester tester, UsersCubit users, {AskedService? existing}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: RequestFormPage(cubit: users, user: user, existing: existing),
        ),
      ),
    ));
    await tester.pumpAndSettle();
  }

  Future<void> toStep(WidgetTester tester, int target) async {
    for (int step = 1; step < target; step++) {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('الخطوة ${step + 1} من 6'), findsOneWidget, reason: 'step ${step + 1} not reached: the fixture draft is not a whole project');
    }
  }

  /// The form at the budget step (the fifth), over a draft whose budgets are empty, the publish counted.
  Future<_Users> openAtBudget(WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{_key: _draft()});
    final _Users users = _Users();
    await pumpForm(tester, users);
    await toStep(tester, 5);
    expect(_boxFinder(_boxes[0]), findsOneWidget, reason: 'the «من» box is not on the fifth step, or nothing below proves anything');
    expect(_boxFinder(_boxes[1]), findsOneWidget, reason: 'the «إلى» box is not on the fifth step');
    expect(_shown(tester, _boxes[0]), '', reason: 'CONTROL: the restored draft left the min box empty');
    expect(_shown(tester, _boxes[1]), '', reason: 'CONTROL: the restored draft left the max box empty');
    return users;
  }

  /// What [b] must hold once [shown] is in it, step by step to where it is used: the box, the draft the next step writes, and the project the publish hands the cubit.
  /// [draft] is the box's text in the draft; [body] its number in the project. The other box was never touched: empty in the draft, 0 in the project.
  Future<void> carries(WidgetTester tester, _Users users, _Box b, {required String shown, required String draft, required num body}) async {
    expect(_shown(tester, b), shown, reason: 'the box');
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget);
    final Map<String, dynamic> saved = jsonDecode((await SharedPreferences.getInstance()).getString(_key)!) as Map<String, dynamic>;
    expect(saved[b.draftKey], draft, reason: 'the draft the step wrote');
    expect(saved[b.otherDraftKey], '', reason: 'the other box was not touched');
    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    expect(users.published, hasLength(1), reason: 'the publish never left the phone, so the project below is not there to read');
    expect(b.bodyOf(users.published.single), body, reason: 'the project handed to the cubit');
    expect(b.otherBodyOf(users.published.single), 0, reason: 'the other box was not touched');
    expect(tester.takeException(), isNull);
  }

  for (final _Box b in _boxes) {
    testWidgets('${b.name}: «١٢٣٤٥» typed on an Arabic keyboard is 12345 in the box, the draft and the project', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      await _type(tester, b, '١٢٣٤٥');
      await carries(tester, users, b, shown: '12345', draft: '12345', body: 12345);
    });

    testWidgets('${b.name}: «۵۰۰۰» typed with the Persian digits is 5000 in the box, the draft and the project', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      await _type(tester, b, '۵۰۰۰');
      await carries(tester, users, b, shown: '5000', draft: '5000', body: 5000);
    });

    testWidgets('${b.name}: «١2٣» pasted, the two alphabets mixed, is 123', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      await _paste(tester, b, '١2٣');
      await carries(tester, users, b, shown: '123', draft: '123', body: 123);
    });

    testWidgets('${b.name}: «750» typed with the Latin digits is still 750 (the control: today\'s answer)', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      await _type(tester, b, '750');
      await carries(tester, users, b, shown: '750', draft: '750', body: 750);
    });

    testWidgets('${b.name}: a letter is still refused, alone and between Arabic digits', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      await _type(tester, b, 'abc');
      expect(_shown(tester, b), '', reason: 'a letter got into a number box');
      await _type(tester, b, 'ج');
      expect(_shown(tester, b), '', reason: 'an Arabic letter got into a number box');
      await _type(tester, b, '١a٢');
      await carries(tester, users, b, shown: '12', draft: '12', body: 12);
    });

    testWidgets('${b.name}: the nine-digit limit holds for Arabic digits: a tenth typed is refused, and ten pasted keep nine', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, b, '١٢٣٤٥٦٧٨٩');
      expect(_shown(tester, b), '123456789', reason: 'nine Arabic digits are nine digits');
      await _type(tester, b, '٠');
      expect(_shown(tester, b), '123456789', reason: 'a tenth Arabic digit was taken');
      // Flutter's own length limit refuses a paste outright into a box already at its limit, so the box is emptied between the three.
      await _paste(tester, b, '');
      await _paste(tester, b, '٩٨٧٦٥٤٣٢١٠');
      expect(_shown(tester, b), '987654321', reason: 'ten Arabic digits pasted were not cut to nine');
      await _paste(tester, b, '');
      await _paste(tester, b, '۱۲۳۴۵۶۷۸۹۰');
      expect(_shown(tester, b), '123456789', reason: 'ten Persian digits pasted were not cut to nine');
      // The limit counts the digits the filter leaves, not the characters pasted (head review A1): a limit run before the
      // filter would cut «12,500,000» (10 characters) to «12,500,00» and leave 1250000, a tenth of the budget, without a word.
      await _paste(tester, b, '');
      await _paste(tester, b, '12,500,000');
      expect(_shown(tester, b), '12500000', reason: 'the nine-digit limit counted the pasted commas');
      expect(tester.takeException(), isNull);
    });

    testWidgets('${b.name}: B20, today\'s behaviour (not the owner\'s rule): a separator is dropped, so «10.5» is 105 and «4,5» is 45', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, b, '10.5');
      expect(_shown(tester, b), '105', reason: 'OPEN B20: when the budget moves to IN-4\'s money reader this row changes with it');
      await _paste(tester, b, '٤,٥');
      expect(_shown(tester, b), '45', reason: 'OPEN B20: the Arabic digits fold and the separator is dropped, as before');
    });
  }

  testWidgets('BOTH BOXES TOGETHER: «٧٥٠٠٠٠» and «۱٥٠٠٠٠٠» typed one after the other are 750000 and 1500000 in the draft and the project', (WidgetTester tester) async {
    final _Users users = await openAtBudget(tester);
    await _type(tester, _boxes[0], '٧٥٠٠٠٠');
    await _type(tester, _boxes[1], '۱٥۰۰۰۰۰');
    expect(_shown(tester, _boxes[0]), '750000');
    expect(_shown(tester, _boxes[1]), '1500000');
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    final Map<String, dynamic> saved = jsonDecode((await SharedPreferences.getInstance()).getString(_key)!) as Map<String, dynamic>;
    expect(saved['budgetMin'], '750000');
    expect(saved['budgetMax'], '1500000');
    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    expect(users.published, hasLength(1));
    expect(users.published.single.budgetMin, 750000);
    expect(users.published.single.budgetMax, 1500000);
    expect(tester.takeException(), isNull);
  });

  testWidgets('AN EDIT of a project shows its stored budget as it was stored, and saves it unchanged', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final _Editor users = _Editor();
    await pumpForm(tester, users, existing: _project());
    expect(find.textContaining('الخطوة 1 من 6'), findsOneWidget);
    await toStep(tester, 5);
    expect(_shown(tester, _boxes[0]), '750000', reason: 'the stored minimum, in Latin digits as it was stored');
    expect(_shown(tester, _boxes[1]), '1500000', reason: 'the stored maximum');
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('الخطوة 6 من 6'), findsOneWidget);
    await tester.tap(find.text('حفظ التعديلات'));
    await tester.pumpAndSettle();
    expect(users.saved, hasLength(1), reason: 'the button did not save');
    expect(users.saved.single.budgetMin, 750000);
    expect(users.saved.single.budgetMax, 1500000);
    expect(tester.takeException(), isNull);
  });
}
