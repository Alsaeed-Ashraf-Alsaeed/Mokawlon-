// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GOODS FORM'S NUMBER BOXES KEEP THE POINT THEY ARE GIVEN AND NAME IT (goods IN-3; PLAN-IN §2, decisions R32, R33, R34, R48). The form's count and minimum-order boxes took «2.5» as 25 on a counted unit (the
// point was refused, the next digit landed after it); an integer question of step 2 answered nothing for «4500.5»; every Persian digit emptied every number box, the price included. Now:
//   * the integer question keeps the point and says «{السؤال}: أدخل رقمًا صحيحًا بلا كسور» under itself; the goods gate refuses the same fraction with the same sentence (the box sends the number, not null);
//   * the count and minimum-order boxes of a counted unit keep the point and say «تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3» under themselves; the existing gate refuses with it;
//   * the box's own sentence is hidden while the form's gate marks the same question: one sentence under a question, never two (R48);
//   * Persian and Urdu digits are read as 0-9 in the price, the quantity and the minimum order.
// The sentences are written out by hand. Driven as a seller drives the form: typed key by key and pasted, «التالي», the send.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552170078, through goods_form_harness.dart).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale;

const String _hoursWhole = 'ساعات التشغيل: أدخل رقمًا صحيحًا بلا كسور';
const String _hoursPoints = 'ساعات التشغيل: اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _bagsWhole = 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3';

SpecField _field(List<SpecField> of, String key) => of.firstWhere((SpecField f) => f.key == key);

Finder _hoursBox() => find.descendant(of: scopeOf('excavator', _sale, 'operatingHours'), matching: find.byType(TextField));
Finder _hoursSentence() => find.byKey(const ValueKey<String>('spec-whole-operatingHours'), skipOffstage: false);

/// TYPED into the TextField [box]: one edit per character at the end of what it holds now.
Future<void> _typeInto(WidgetTester tester, Finder box, String keys) async {
  await tester.showKeyboard(box);
  for (final int rune in keys.runes) {
    final String now = tester.widget<TextField>(box).controller!.text;
    final String next = now + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// TYPED into the step-3 box keyed [key] ('goods-quantity', 'goods-min-order', 'goods-price').
Future<void> _typeKey(WidgetTester tester, String key, String keys) => _typeInto(tester, find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.byType(TextField)), keys);

Finder _marksUnder(String id) => find.byKey(ValueKey<String>('goods-marks-$id'), skipOffstage: false);
Finder _hoursMarks() => find.byKey(const ValueKey<String>('spec-marks-operatingHours'), skipOffstage: false);
Finder _wholeUnder(String id) => find.byKey(ValueKey<String>('goods-whole-$id'), skipOffstage: false);

/// A cement sale by [unit], opened on its step 3 (the quantity and the price), with [quantity] already written.
Future<ApiWrites> _stepThree(WidgetTester tester, {String unit = 'كيس', String quantity = '10', Map<String, dynamic> extra = const <String, dynamic>{}}) =>
    openGoodsForm(tester, draft: stepTwoDraft('cement', _sale, extra: <String, dynamic>{'unit': unit, 'quantity': quantity, ...extra}), screen: kTallStep, openOnStep: 2);

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('W4: THE GOODS GATE refuses a fraction in an integer question, with the box\'s sentence (after the min and max sentences, which do not move)', () {
    final SpecField hours = _field(kMachineFields, 'operatingHours');
    final SpecField year = _field(kMachineFields, 'manufactureYear');
    final SpecField tons = _field(kListingTypes['mobileCrane']!.fields, 'capacityTons');

    test('an integer question that holds 4500.5 is refused with «{السؤال}: أدخل رقمًا صحيحًا بلا كسور»', () {
      expect(listingAnswerProblem(hours, 4500.5), _hoursWhole);
      expect(listingAnswerProblem(year, 2018.7), 'سنة الصنع: أدخل رقمًا صحيحًا بلا كسور');
      expect(listingAnswerProblem(hours, 0.5), _hoursWhole, reason: 'a fraction below one is a fraction');
      expect(listingAnswerProblem(hours, '4500.5'), _hoursWhole, reason: 'the shared check reads a numeric string as a number, so the gate does too (the server keeps one)');
    });

    test('R54: A DOUBLE IN AN INTEGER QUESTION IS REFUSED, whole-valued too: 4.0 is what «4.000» typed becomes, and a seller who writes thousands with a dot means four thousand', () {
      expect(listingAnswerProblem(hours, 4500.0), _hoursWhole);
      expect(listingAnswerProblem(hours, 4.0), _hoursWhole);
      expect(listingAnswerProblem(hours, 10.0), _hoursWhole);
      expect(listingAnswerProblem(hours, 0.0), _hoursWhole);
      expect(listingAnswerProblem(year, 2018.0), 'سنة الصنع: أدخل رقمًا صحيحًا بلا كسور');
      expect(listingAnswerProblem(hours, '4500.0'), _hoursWhole, reason: 'a numeric string with a digit after its point is the same');
      expect(listingAnswerProblem(hours, '4.000'), _hoursWhole);
    });

    test('CONTROLS: an int, nothing, a numeric string with no digit after its point are accepted; a decimal question takes 4500.5 and 4.0', () {
      expect(listingAnswerProblem(hours, 4500), isNull);
      expect(listingAnswerProblem(hours, null), isNull, reason: 'optional and empty');
      expect(listingAnswerProblem(hours, '4500'), isNull);
      expect(listingAnswerProblem(hours, '4500.'), isNull, reason: 'a bare point has no digit after it');
      expect(listingAnswerProblem(hours, 0), isNull);
      expect(listingAnswerProblem(tons, 4.0), isNull, reason: 'a decimal question is a number of any shape');
      expect(listingAnswerProblem(hours, 0), isNull);
      expect(tons.kind, SpecKind.decimal, reason: 'the control question is a decimal one');
      expect(listingAnswerProblem(tons, 4.5), isNull);
      expect(listingAnswerProblem(tons, 1.25), isNull);
    });

    test('A FRACTION OVER THE MAX OR UNDER THE MIN says the max or the min sentence FIRST: those words do not move', () {
      expect(listingAnswerProblem(hours, 200000.5), 'ساعات التشغيل: أعلى قيمة 200000');
      expect(listingAnswerProblem(year, 1949.5), 'سنة الصنع: أقل قيمة 1950');
      expect(listingAnswerProblem(hours, -0.5), 'ساعات التشغيل: أقل قيمة 0');
    });

    test('A WORD THAT IS NOT A NUMBER keeps the shared sentence, not this one', () {
      expect(listingAnswerProblem(hours, 'abc'), 'ساعات التشغيل: أدخل رقمًا صحيحًا');
    });

    test('EVERY QUESTION of a type is checked: listingSpecProblems names the integer question that holds a fraction, once, and no other', () {
      final ListingTypeSpec spec = kListingTypes['excavator']!;
      final Map<String, dynamic> specs = <String, dynamic>{...filledSpecs(spec, _sale), 'operatingHours': 4500.5};
      final List<({String key, String message})> problems = listingSpecProblems(spec, _sale, specs);
      expect(problems.where((({String key, String message}) p) => p.key == 'operatingHours').map((({String key, String message}) p) => p.message).toList(), <String>[_hoursWhole]);
      expect(problems.where((({String key, String message}) p) => p.key != 'operatingHours'), isEmpty, reason: 'nothing else is wrong with the draft');
      specs['operatingHours'] = 4500;
      expect(listingSpecProblems(spec, _sale, specs), isEmpty, reason: 'CONTROL: the whole number passes');
    });
  });

  group('W5: THE GOODS FORM, step 2: an integer question typed «4500.5» is named, refused with the same sentence, and fixed to the whole number', () {
    testWidgets('typed «4500.5»: the box keeps it, the sentence is under it at once; «التالي» refuses with the same sentence and the box does not say it twice; «4500» passes, and the wire carries the int 4500', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      expect(_hoursBox(), findsOneWidget);
      await _typeInto(tester, _hoursBox(), '4500٫5');
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500.5', reason: 'the point is kept: «٫» is read as the point, and «45005» is the bug');
      expect(_hoursSentence(), findsOneWidget, reason: 'the box names it as soon as it holds a fraction');
      expect(tester.widget<Text>(_hoursSentence()).data, _hoursWhole);
      expect(markUnder(tester, 'spec:operatingHours'), isNull, reason: 'the form has not been asked to move on yet');

      await nextStep(tester);
      expect(stepTwoTitle, findsOneWidget, reason: 'the gate holds the seller on step 2');
      expectMarked(tester, 'spec:operatingHours', _hoursWhole);
      expect(_hoursSentence(), findsNothing, reason: 'R48: the form marks the question, so the box says nothing of its own: one sentence under it, not two');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('goods-frame-spec:operatingHours'), skipOffstage: false), matching: find.text(_hoursWhole, skipOffstage: false)), findsOneWidget);

      await tester.enterText(_hoursBox(), '4500');
      await tester.pump();
      expect(markUnder(tester, 'spec:operatingHours'), isNull, reason: 'a mark goes when ITS field changes');
      expect(_hoursSentence(), findsNothing);
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: 'the whole number passes the gate');
      await nextStep(tester, 2);
      await sendForm(tester);
      final Object? sent = sentOne(api).specs['operatingHours'];
      expect(sent, isA<int>().having((int v) => v, 'value', 4500));
      final Map<String, dynamic> body = wireBodyOf(sentOne(api));
      expect(jsonEncode(body['specs']), matches(RegExp(r'"operatingHours":4500[,}]')), reason: 'on the wire a whole number is written 4500, never 4500.0');
    });

    testWidgets('PASTED «4500.5» is kept the same way (v1 of the plan would have emptied the box), and «٤٥٠٠٫٥» is read as 4500.5', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      await tester.enterText(_hoursBox(), '4500.5');
      await tester.pump();
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500.5');
      expect(_hoursSentence(), findsOneWidget);
      await tester.enterText(_hoursBox(), '٤٥٠٠٫٥');
      await tester.pump();
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500.5');
      expect(_hoursSentence(), findsOneWidget);
    });

    testWidgets('A RESTORED DRAFT that holds 4500.5 is drawn «4500.5» with its sentence, and is refused the same way', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _sale, specs: <String, dynamic>{'operatingHours': 4500.5}));
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500.5');
      expect(_hoursSentence(), findsOneWidget, reason: 'drawn from the first frame');
      await nextStep(tester);
      expectMarked(tester, 'spec:operatingHours', _hoursWhole);
      expect(_hoursSentence(), findsNothing);
    });

    testWidgets('A SAVED GOOD whose answer is 4500.5 (an old row, or one the site stored) is refused at the step until it is fixed, one key at a time', (WidgetTester tester) async {
      await openGoodsForm(
        tester,
        existing: savedListing(type: 'excavator', offer: _sale, unit: 'وحدة', quantity: 1, specs: <String, dynamic>{...filledSpecs(kListingTypes['excavator']!, _sale), 'operatingHours': 4500.5}),
        screen: kTallStep,
        openOnStep: 1,
      );
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500.5');
      expect(_hoursSentence(), findsOneWidget);
      await nextStep(tester);
      expectMarked(tester, 'spec:operatingHours', _hoursWhole);
      await _typeKeyless(tester);
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500.', reason: 'a backspace is an ordinary edit');
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: '«4500.» is a whole number');
    });

    testWidgets('R54: «4500.0» typed is a fraction in an integer question: the sentence, and «التالي» refuses with it; «4500.» (a bare point) is whole and passes as the int 4500 on the wire', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      await _typeInto(tester, _hoursBox(), '4500.0');
      expect(_hoursSentence(), findsOneWidget, reason: 'a digit after the point');
      await nextStep(tester);
      expectMarked(tester, 'spec:operatingHours', _hoursWhole);
      expect(_hoursSentence(), findsNothing, reason: 'R48: the mark carries it');
      await tester.enterText(_hoursBox(), '4500.');
      await tester.pump();
      expect(_hoursSentence(), findsNothing, reason: 'a bare point has no digit after it');
      expect(markUnder(tester, 'spec:operatingHours'), isNull);
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['operatingHours'], isA<int>().having((int v) => v, 'value', 4500));
      expect(jsonEncode(wireBodyOf(sentOne(api))['specs']), isNot(contains('4500.')), reason: 'on the wire a whole number is written 4500');
    });

    testWidgets('R54: THOUSANDS WRITTEN WITH A DOT are never published as the small number: «10.000» typed is named and refused (it was answered 10), «2.000.000» typed is KEPT whole (it was cut to «2.000») and named by its second point', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      await _typeInto(tester, _hoursBox(), '10.000');
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '10.000');
      expect(_hoursSentence(), findsOneWidget);
      await nextStep(tester);
      expectMarked(tester, 'spec:operatingHours', _hoursWhole);
      expect(stepTwoTitle, findsOneWidget, reason: 'held on step 2: nothing was answered 10');
      await tester.enterText(_hoursBox(), '');
      await tester.pump();
      await _typeInto(tester, _hoursBox(), '2.000.000');
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '2.000.000', reason: 'the second point is KEPT, and said: the box refused it before and the digits after it landed after the gap');
      expect(_hoursSentence(), findsNothing, reason: 'it is not a fraction sentence: it has a second point');
      expect(tester.widget<Text>(_hoursMarks()).data, _hoursPoints);
      await nextStep(tester);
      expectMarked(tester, 'spec:operatingHours', _hoursPoints);
      expect(stepTwoTitle, findsOneWidget);
    });

    testWidgets('R54: A SAVED GOOD whose answer is the double 4500.0 (the site or the API stored it so) is a fraction too: drawn «4500.0» with its sentence, refused at the step', (WidgetTester tester) async {
      await openGoodsForm(
        tester,
        existing: savedListing(type: 'excavator', offer: _sale, unit: 'وحدة', quantity: 1, specs: <String, dynamic>{...filledSpecs(kListingTypes['excavator']!, _sale), 'operatingHours': 4500.0}),
        screen: kTallStep,
        openOnStep: 1,
      );
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500.0');
      expect(_hoursSentence(), findsOneWidget);
      await nextStep(tester);
      expectMarked(tester, 'spec:operatingHours', _hoursWhole);
    });
  });

  group('W6: THE COUNT AND MINIMUM-ORDER BOXES of a counted unit keep «2.5» (it was 25) and say «تُحسب الأكياس بالعدد الصحيح»', () {
    testWidgets('a bag quantity typed «2.5» stays «2.5», the sentence is under it; «التالي» refuses with the same sentence, said once under the box; the answer 2.5 was never 25', (WidgetTester tester) async {
      await _stepThree(tester);
      expect(_wholeUnder('quantity'), findsNothing, reason: 'CONTROL: «10» says nothing');
      await tester.enterText(fieldIn('goods-quantity'), '');
      await tester.pump();
      await _typeKey(tester, 'goods-quantity', '2.5');
      expect(textOf(tester, 'goods-quantity'), '2.5', reason: 'the point is kept, and «25» is the bug');
      expect(_wholeUnder('quantity'), findsOneWidget);
      expect(tester.widget<Text>(_wholeUnder('quantity')).data, _bagsWhole);
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: 'held on step 3');
      expectMarked(tester, 'quantity', _bagsWhole);
      expect(_wholeUnder('quantity'), findsNothing, reason: 'R48: the form marks the quantity, so the box says nothing of its own');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('goods-frame-quantity'), skipOffstage: false), matching: find.text(_bagsWhole, skipOffstage: false)), findsOneWidget);
      await tester.enterText(fieldIn('goods-quantity'), '3');
      await tester.pump();
      expect(markUnder(tester, 'quantity'), isNull);
      await nextStep(tester);
      expect(find.text('الخطوة 4 من 5 — الموقع'), findsOneWidget, reason: 'a whole number passes');
    });

    testWidgets('the minimum order the same: typed «2.5» is «2.5», the sentence under it, refused with it', (WidgetTester tester) async {
      await _stepThree(tester, extra: <String, dynamic>{'minOrder': '1'});
      await tester.enterText(fieldIn('goods-min-order'), '');
      await tester.pump();
      await _typeKey(tester, 'goods-min-order', '2.5');
      expect(textOf(tester, 'goods-min-order'), '2.5');
      expect(_wholeUnder('minOrder'), findsOneWidget);
      expect(tester.widget<Text>(_wholeUnder('minOrder')).data, _bagsWhole);
      await nextStep(tester);
      expectMarked(tester, 'minOrder', _bagsWhole);
      expect(_wholeUnder('minOrder'), findsNothing);
    });

    testWidgets('PASTED «2.5» and «٢٫٥» are kept the same way: «2.5», never «25», never refused whole', (WidgetTester tester) async {
      await _stepThree(tester);
      await typeInto(tester, 'goods-quantity', '2.5');
      expect(textOf(tester, 'goods-quantity'), '2.5');
      await typeInto(tester, 'goods-quantity', '٢٫٥');
      expect(textOf(tester, 'goods-quantity'), '2.5');
      expect(_wholeUnder('quantity'), findsOneWidget);
    });

    testWidgets('A MEASURED UNIT (tons) takes «2.5»: no sentence, accepted; «2.0» on a bag is a fraction of zero digits and is refused as the gate has always refused it', (WidgetTester tester) async {
      await _stepThree(tester, unit: 'طن', quantity: '');
      await _typeKey(tester, 'goods-quantity', '2.5');
      expect(textOf(tester, 'goods-quantity'), '2.5');
      expect(_wholeUnder('quantity'), findsNothing, reason: 'tons carry a fraction');
      await nextStep(tester);
      expect(find.text('الخطوة 4 من 5 — الموقع'), findsOneWidget, reason: '2.5 طن is accepted');
      await prevStep(tester);
      await tapKey(tester, 'unit-كيس');
      expect(_wholeUnder('quantity'), findsOneWidget, reason: 'the unit became a bag with «2.5» still written: named at once');
      await tester.enterText(fieldIn('goods-quantity'), '');
      await tester.pump();
      await _typeKey(tester, 'goods-quantity', '2.0');
      expect(textOf(tester, 'goods-quantity'), '2.0');
      expect(_wholeUnder('quantity'), findsOneWidget, reason: '«2.0» carries a decimal place on a counted unit: the gate\'s own test (decimalPlacesOf > 0)');
      await nextStep(tester);
      expectMarked(tester, 'quantity', _bagsWhole);
    });

    testWidgets('THE BOX KEEPS ITS PLACE IN THE TREE while the sentence comes and goes: the same editor and its focus, so the keyboard stays open while the seller types «2.5» and takes the point away again', (WidgetTester tester) async {
      await _stepThree(tester);
      await tester.enterText(fieldIn('goods-quantity'), '');
      await tester.pump();
      final Finder editor = find.descendant(of: fieldIn('goods-quantity'), matching: find.byType(EditableText));
      final EditableTextState before = tester.state<EditableTextState>(editor);
      await _typeKey(tester, 'goods-quantity', '2.5');
      expect(_wholeUnder('quantity'), findsOneWidget, reason: 'CONTROL: the sentence has come');
      expect(identical(tester.state<EditableTextState>(editor), before), isTrue, reason: 'the box was not recreated when the sentence came: a recreated box loses its focus and the phone\'s keyboard closes mid-number');
      expect(before.widget.focusNode.hasFocus, isTrue);
      final Finder box = find.descendant(of: fieldIn('goods-quantity'), matching: find.byType(TextField));
      for (int i = 0; i < 2; i++) {
        final String now = tester.widget<TextField>(box).controller!.text;
        final String next = now.substring(0, now.length - 1);
        tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
        await tester.pump();
      }
      expect(textOf(tester, 'goods-quantity'), '2');
      expect(_wholeUnder('quantity'), findsNothing, reason: 'CONTROL: the sentence has gone');
      expect(identical(tester.state<EditableTextState>(editor), before), isTrue, reason: 'nor when it went');
      expect(before.widget.focusNode.hasFocus, isTrue);
    });

    testWidgets('A POINT AFTER THE LAST DIGIT («2.») says nothing, and the keypad still follows the unit: a bag has none, a ton has the point', (WidgetTester tester) async {
      await _stepThree(tester);
      await tester.enterText(fieldIn('goods-quantity'), '');
      await tester.pump();
      await _typeKey(tester, 'goods-quantity', '2.');
      expect(textOf(tester, 'goods-quantity'), '2.');
      expect(_wholeUnder('quantity'), findsNothing, reason: '«2.» has no decimal place');
      final TextField bag = tester.widget<TextField>(find.descendant(of: fieldIn('goods-quantity'), matching: find.byType(TextField)));
      expect(bag.keyboardType, const TextInputType.numberWithOptions(decimal: false), reason: 'the keypad of a bag has no point');
      await tapKey(tester, 'unit-طن');
      final TextField ton = tester.widget<TextField>(find.descendant(of: fieldIn('goods-quantity'), matching: find.byType(TextField)));
      expect(ton.keyboardType, const TextInputType.numberWithOptions(decimal: true), reason: 'the keypad of a ton has the point');
    });

    testWidgets('THE PRICE BOX says nothing of «2.5» (a price), and names «2.555» (a third decimal): it kept the third decimal where it refused it before («10.000» was «10.00»: ten riyals)', (WidgetTester tester) async {
      await _stepThree(tester);
      await _typeKey(tester, 'goods-price', '2.5');
      expect(textOf(tester, 'goods-price'), '2.5');
      expect(_wholeUnder('price'), findsNothing);
      expect(_marksUnder('price'), findsNothing);
      await _typeKey(tester, 'goods-price', '55');
      expect(textOf(tester, 'goods-price'), '2.555', reason: 'the third decimal of a price is KEPT, and named');
      expect(tester.widget<Text>(_marksUnder('price')).data, 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف');
      await _typeKey(tester, 'goods-price', '5');
      expect(textOf(tester, 'goods-price'), '2.555', reason: 'a 4th decimal after an all-digit tail is refused');
    });
  });

  group('W7: PERSIAN AND URDU DIGITS (R34) are read in the price, the quantity and the minimum order', () {
    testWidgets('the price «۴۵۰۰» is 4500 and «۴۵۰۰٫۵» is 4500.5, typed and pasted; the gate accepts it and it is sent as 4500.5', (WidgetTester tester) async {
      final ApiWrites api = await _stepThree(tester);
      await tester.enterText(fieldIn('goods-price'), '۴۵۰۰');
      await tester.pump();
      expect(textOf(tester, 'goods-price'), '4500', reason: 'pasted');
      await tester.enterText(fieldIn('goods-price'), '');
      await tester.pump();
      await _typeKey(tester, 'goods-price', '۴۵۰۰٫۵');
      expect(textOf(tester, 'goods-price'), '4500.5', reason: 'typed');
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(sentOne(api).price, 4500.5);
    });

    testWidgets('the quantity «۱۲۰» is 120 and the minimum order «۳۰» is 30 (a bag)', (WidgetTester tester) async {
      await _stepThree(tester, extra: <String, dynamic>{'minOrder': '1'});
      await tester.enterText(fieldIn('goods-quantity'), '۱۲۰');
      await tester.enterText(fieldIn('goods-min-order'), '۳۰');
      await tester.pump();
      expect(textOf(tester, 'goods-quantity'), '120');
      expect(textOf(tester, 'goods-min-order'), '30');
      await nextStep(tester);
      expect(markUnder(tester, 'quantity'), isNull);
      expect(markUnder(tester, 'minOrder'), isNull);
    });

    testWidgets('the integer question of step 2: «۴۵۰۰» is 4500 and no sentence', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      await _typeInto(tester, _hoursBox(), '۴۵۰۰');
      expect(tester.widget<TextField>(_hoursBox()).controller!.text, '4500');
      expect(_hoursSentence(), findsNothing);
    });
  });

  group('W2 in the form: THE DECIMAL QUESTION reads «1٫5» as 1.5 (it was 15) and the wire carries 1.5', () {
    testWidgets('a mobile crane\'s «الحمولة» typed «1٫5» and pasted «١٫٥» is 1.5, never 15', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('mobileCrane', _sale));
      final Finder box = find.descendant(of: scopeOf('mobileCrane', _sale, 'capacityTons'), matching: find.byType(TextField));
      await tester.enterText(box, '');
      await _typeInto(tester, box, '1٫5');
      expect(tester.widget<TextField>(box).controller!.text, '1.5');
      await tester.enterText(box, '١٫٥');
      await tester.pump();
      expect(tester.widget<TextField>(box).controller!.text, '1.5');
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['capacityTons'], 1.5);
    });
  });
}

/// One backspace at the end of the integer question of step 2.
Future<void> _typeKeyless(WidgetTester tester) async {
  final Finder box = _hoursBox();
  await tester.showKeyboard(box);
  final String now = tester.widget<TextField>(box).controller!.text;
  final String next = now.substring(0, now.length - 1);
  tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
  await tester.pump();
}
