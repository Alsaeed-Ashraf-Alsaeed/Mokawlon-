// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A NUMBER BOX COMES BACK WITH WHAT WAS TYPED IN IT (goods E11, pathwalk's PROP-NUM-A nit F2). The form's PageView disposes a step that is off screen and builds it anew on the way back, and the
// shared question box (`SpecFieldInput`, drawn by the goods, property and project forms) then printed the form's value: a whole-number question's refused «4.000» came back «4.0», a decimal «2.50»
// came back «2.5». Still refused, but the seller's own text was rewritten. Now the box keeps what was typed in the route's PageStorage and starts with it when it still means exactly what the form holds
// (the same answer, of the same type); otherwise it prints the value as it always did. The gate and the kept answer are untouched.
// Every expectation is a literal written here.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552170078 through goods_form_harness.dart).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale;
const String _hoursWhole = 'ساعات التشغيل: أدخل رقمًا صحيحًا بلا كسور';

Finder _boxIn(String key) => find.descendant(of: scopeOf('excavator', _sale, key), matching: find.byType(TextField));

String _textIn(WidgetTester tester, Finder box) => tester.widget<TextField>(box).controller!.text;

/// TYPED into the TextField [box]: one edit per character at the end of what it holds now.
Future<void> _typeInto(WidgetTester tester, Finder box, String keys) async {
  await tester.showKeyboard(box);
  for (final int rune in keys.runes) {
    final String next = _textIn(tester, box) + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

SpecField _question(String key) => fieldsFor(kListingTypes['excavator']!, _sale).firstWhere((SpecField f) => f.key == key);

/// One box of the shared question widget on a page of its own route, given the answer [held] holds; [shown] false takes it off the tree (as the PageView does), true builds it anew.
class _Boxes {
  final Map<String, dynamic> held = <String, dynamic>{};
  bool shown = true;
  late StateSetter _set;

  Future<void> pump(WidgetTester tester, List<({Key? key, String name, SpecField field})> boxes) => tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Scaffold(
            body: StatefulBuilder(builder: (BuildContext context, StateSetter setState) {
              _set = setState;
              return ListView(children: <Widget>[
                if (shown)
                  for (final ({Key? key, String name, SpecField field}) b in boxes)
                    SpecFieldInput(key: b.key, field: b.field, value: held[b.name], onChanged: (dynamic v) => held[b.name] = v),
              ]);
            }),
          ),
        ),
      ));

  /// Off the tree, [change] made to what the form holds, then built anew.
  Future<void> rebuild(WidgetTester tester, [void Function(Map<String, dynamic> held)? change]) async {
    _set(() => shown = false);
    await tester.pump();
    expect(find.byType(SpecFieldInput), findsNothing, reason: 'the boxes are gone, as a step the PageView disposed');
    _set(() {
      change?.call(held);
      shown = true;
    });
    await tester.pump();
  }
}

Finder _nth(int i) => find.descendant(of: find.byType(SpecFieldInput).at(i), matching: find.byType(TextField));

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  testWidgets('THE GOODS FORM, step 2 left and opened again: «ساعات التشغيل» typed «4.000» comes back «4.000» (was «4.0») and still refused; «سعة البكت» typed «2.50» comes back «2.50» (was «2.5»)',
      (WidgetTester tester) async {
    await openStepTwo(tester, stepTwoDraft('excavator', _sale));
    await _typeInto(tester, _boxIn('operatingHours'), '4.000');
    await _typeInto(tester, _boxIn('bucketCapacityM3'), '2.50');
    expect(find.byKey(const ValueKey<String>('spec-whole-operatingHours'), skipOffstage: false), findsOneWidget, reason: 'CONTROL: the box names the fraction');
    await nextStep(tester);
    expect(stepTwoTitle, findsOneWidget, reason: 'CONTROL: the gate holds the seller on step 2');

    await prevStep(tester);
    expect(find.text('الخطوة 1 من 5 — الصنف ونوع الإعلان'), findsOneWidget);
    expect(_boxIn('operatingHours'), findsNothing, reason: 'step 2 is disposed while step 1 is shown: the box is built anew on the way back');
    await nextStep(tester);
    expect(stepTwoTitle, findsOneWidget);
    expect(<String>[_textIn(tester, _boxIn('operatingHours')), _textIn(tester, _boxIn('bucketCapacityM3'))], <String>['4.000', '2.50'], reason: 'what the seller typed, not «4.0» and «2.5»');

    await nextStep(tester);
    expect(stepTwoTitle, findsOneWidget, reason: '«4.000» is still a fraction in a whole-number question');
    expect(markUnder(tester, 'spec:operatingHours'), _hoursWhole);

    await tester.enterText(_boxIn('operatingHours'), '4000');
    await tester.pump();
    await nextStep(tester);
    expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: 'the whole number passes');
    await prevStep(tester);
    expect(<String>[_textIn(tester, _boxIn('operatingHours')), _textIn(tester, _boxIn('bucketCapacityM3'))], <String>['4000', '2.50']);
  });

  testWidgets('THE GUARD: the typed text comes back only while it still means what the form holds; an answer the form changed since prints the value as before', (WidgetTester tester) async {
    final _Boxes page = _Boxes();
    await page.pump(tester, <({Key? key, String name, SpecField field})>[(key: const ValueKey<String>('bucket'), name: 'bucket', field: _question('bucketCapacityM3'))]);
    await _typeInto(tester, _nth(0), '2.50');
    expect(page.held['bucket'], 2.5);
    await page.rebuild(tester);
    expect(_textIn(tester, _nth(0)), '2.50', reason: 'the same answer: the typed text');
    await page.rebuild(tester, (Map<String, dynamic> held) => held['bucket'] = 3.0);
    expect(_textIn(tester, _nth(0)), '3.0', reason: 'another answer: the value, printed as before');
  });

  testWidgets('THE GUARD READS THE TYPE: «4» typed is the whole 4; a form that now holds the fraction 4.0 is drawn «4.0» (the box\'s own sentence then agrees with the gate), not «4»', (WidgetTester tester) async {
    final _Boxes page = _Boxes();
    await page.pump(tester, <({Key? key, String name, SpecField field})>[(key: const ValueKey<String>('hours'), name: 'hours', field: _question('operatingHours'))]);
    await _typeInto(tester, _nth(0), '4');
    expect(page.held['hours'], isA<int>());
    await page.rebuild(tester);
    expect(_textIn(tester, _nth(0)), '4', reason: 'CONTROL: the same int');
    await page.rebuild(tester, (Map<String, dynamic> held) => held['hours'] = 4.0);
    expect(_textIn(tester, _nth(0)), '4.0');
    expect(find.byKey(const ValueKey<String>('spec-whole-operatingHours')), findsOneWidget, reason: 'the box names the fraction it holds');
  });

  testWidgets('ONE ENTRY PER BOX: two boxes of ONE question under their own keys, and two boxes of two questions with no key, each come back with its own text', (WidgetTester tester) async {
    final _Boxes keyed = _Boxes();
    await keyed.pump(tester, <({Key? key, String name, SpecField field})>[
      (key: const ValueKey<String>('a|operatingHours'), name: 'a', field: _question('operatingHours')),
      (key: const ValueKey<String>('b|operatingHours'), name: 'b', field: _question('operatingHours')),
    ]);
    await _typeInto(tester, _nth(0), '4.000');
    await _typeInto(tester, _nth(1), '4.00');
    expect(<dynamic>[keyed.held['a'], keyed.held['b']], <dynamic>[4.0, 4.0], reason: 'the same answer from two texts');
    await keyed.rebuild(tester);
    expect(<String>[_textIn(tester, _nth(0)), _textIn(tester, _nth(1))], <String>['4.000', '4.00']);

    final _Boxes bare = _Boxes();
    await bare.pump(tester, <({Key? key, String name, SpecField field})>[
      (key: null, name: 'hours', field: _question('operatingHours')),
      (key: null, name: 'lead', field: _question('leadTimeDays')),
    ]);
    await _typeInto(tester, _nth(0), '4.000');
    await _typeInto(tester, _nth(1), '7.000');
    await bare.rebuild(tester);
    expect(<String>[_textIn(tester, _nth(0)), _textIn(tester, _nth(1))], <String>['4.000', '7.000'], reason: 'a box with no key keeps its text under its question');
  });
}
