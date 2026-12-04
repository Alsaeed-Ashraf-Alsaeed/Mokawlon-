// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GOODS FORM'S NUMBER BOXES KEEP WHAT THEY CANNOT READ AND NAME IT (goods IN-4; PLAN-IN4 §1b-5, §1e, decisions R62, R65, R66). The price, the quantity and the lowest order of step 3 (and the «ريال» and the other number
// questions of steps 2 and 3) dropped a comma at the key («4,5» was 45, the price's «12,345,75» was 1234575), cut a price's third decimal («10.000» was «10.00»: ten riyals) and a measure's («2.500» was 2.5), and refused a
// second point without a word («1.2.3» was «1.23»). Now the box keeps the text, READS a clean grouping («10,000» is ten thousand), and names everything else under itself; the gate refuses it with the same words, and the form
// never sends a number the seller did not write. Driven as a seller drives the form: typed key by key and pasted, «التالي», the send, and the body the API is given.
// Every sentence is written out by hand. Fixtures: backend/etl/fixtures/known-numbers.txt (+966552170078, through goods_form_harness.dart).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart' show ListingPriceUnit;

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale;

const String _s1 = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
const String _s2 = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
const String _s3 = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _s4 = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _s5 = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _s6 = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';
const String _bagsWhole = 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3';
const String _depositLabel = 'مبلغ التأمين (الضمان)';

Finder _boxOf(String key) => find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.byType(TextField));
Finder _marks(String id) => find.byKey(ValueKey<String>('goods-marks-$id'), skipOffstage: false);
Finder _whole(String id) => find.byKey(ValueKey<String>('goods-whole-$id'), skipOffstage: false);
Finder _frame(String id) => find.byKey(ValueKey<String>('goods-frame-$id'), skipOffstage: false);
Finder get _preview => find.byKey(const ValueKey<String>('price-preview'));
Finder get _total => find.byKey(const ValueKey<String>('price-total'));

Future<void> _typeInto(WidgetTester tester, Finder box, String keys) async {
  await tester.showKeyboard(box);
  for (final int rune in keys.runes) {
    final String next = tester.widget<TextField>(box).controller!.text + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

Future<void> _clear(WidgetTester tester, Finder box) async {
  await tester.enterText(box, '');
  await tester.pump();
}

/// [keys] TYPED into [box] (emptied first), or PASTED as one edit.
Future<void> _put(WidgetTester tester, Finder box, String keys, {required bool typed}) async {
  await _clear(tester, box);
  if (typed) {
    await _typeInto(tester, box, keys);
  } else {
    await tester.enterText(box, keys);
    await tester.pump();
  }
}

String _text(WidgetTester tester, Finder box) => tester.widget<TextField>(box).controller!.text;

/// A cement sale by [unit], opened on step 3 (the quantity and the price), with [quantity] already written.
Future<ApiWrites> _stepThree(WidgetTester tester, {String unit = 'كيس', String quantity = '10', Map<String, dynamic> extra = const <String, dynamic>{}}) =>
    openGoodsForm(tester, draft: stepTwoDraft('cement', _sale, extra: <String, dynamic>{'unit': unit, 'quantity': quantity, ...extra}), screen: kTallStep, openOnStep: 2);

/// A hire of an excavator by the day, opened on step 3 (the price and the price terms, «مبلغ التأمين» among them).
Future<ApiWrites> _hireStepThree(WidgetTester tester, {Map<String, dynamic> specs = const <String, dynamic>{}}) =>
    openGoodsForm(tester, draft: stepTwoDraft('excavator', ListingOfferType.rent, specs: specs), screen: kTallStep, openOnStep: 2);

Finder _depositBox() => find.descendant(of: scopeOf('excavator', ListingOfferType.rent, '3|rentDeposit'), matching: find.byType(TextField));

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ----------------------------------------------------------------------------------------------------------------------------------- G1 the price
  group('G1 THE PRICE BOX reads a clean grouping and names everything else', () {
    // (input, the box after, the sentence under it or null, what the preview says when the price is read)
    final List<({String input, String box, String? words, String? preview})> rows = <({String input, String box, String? words, String? preview})>[
      (input: '10,000', box: '10,000', words: null, preview: '10,000 ريال'),
      (input: '10،000', box: '10،000', words: null, preview: '10,000 ريال'),
      (input: '10 000', box: '10 000', words: null, preview: '10,000 ريال'),
      (input: '12,345.75', box: '12,345.75', words: null, preview: '12,345.75 ريال'),
      (input: '10.000', box: '10.000', words: _s5, preview: null),
      (input: '10.255', box: '10.255', words: _s5, preview: null),
      (input: '10,00', box: '10,00', words: _s1, preview: null),
      (input: '4,5', box: '4,5', words: _s1, preview: null),
      (input: '0,75', box: '0,75', words: _s1, preview: null),
      (input: '12,345,75', box: '12,345,75', words: _s1, preview: null),
      (input: '1.2.3', box: '1.2.3', words: _s3, preview: null),
      (input: '2.000.000', box: '2.000.000', words: _s3, preview: null),
    ];
    testWidgets('typed key by key and pasted: the box keeps what it was given, says the sentence, and the preview waits while it is named', (WidgetTester tester) async {
      await _stepThree(tester);
      final Finder price = _boxOf('goods-price');
      for (final row in rows) {
        for (final bool typed in <bool>[true, false]) {
          await _put(tester, price, row.input, typed: typed);
          final String why = '${typed ? 'typed' : 'pasted'} «${row.input}»';
          expect(_text(tester, price), row.box, reason: '$why: the box');
          if (row.words == null) {
            expect(_marks('price'), findsNothing, reason: '$why: a clean grouping says nothing');
            expect(_preview, findsOneWidget, reason: '$why: the preview shows the price');
            expect(tester.widget<Text>(_preview).data, contains(row.preview), reason: '$why: the preview says the number');
          } else {
            expect(tester.widget<Text>(_marks('price')).data, row.words, reason: '$why: the sentence');
            expect(_preview, findsNothing, reason: '$why: the preview waits for the mend (it would say «السعر عند الطلب» or ten riyals)');
            expect(_total, findsNothing, reason: '$why: so does the total');
          }
        }
      }
    });

    testWidgets('a named price is refused at «التالي» with the box\'s own words, once in the question\'s frame; mended, it passes and is sent as the number', (WidgetTester tester) async {
      final ApiWrites api = await _stepThree(tester);
      final Finder price = _boxOf('goods-price');
      await _put(tester, price, '10.000', typed: true);
      await nextStep(tester);
      expectMarked(tester, 'price', _s5);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: 'held on step 3');
      // R48: one sentence under the question. INSIDE its frame the words are said once (the banner repeats the first mark, by design, and is not in the frame); the next key brings the box's own back.
      expect(find.descendant(of: _frame('price'), matching: find.text(_s5)), findsOneWidget, reason: 'the mark says it, the box does not say it again');
      expect(_marks('price'), findsNothing);
      await _put(tester, price, '10,000', typed: true);
      expect(_marks('price'), findsNothing, reason: 'mended: the mark clears with the next key');
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(api.published.length, 1);
      expect(wireBodyOf(sentOne(api))['price'], 10000, reason: '«10,000» is ten thousand riyals on the wire');
    });

    testWidgets('«4,5» is refused and not sent as 45; «12,345.75» is sent as 12345.75', (WidgetTester tester) async {
      final ApiWrites api = await _stepThree(tester);
      final Finder price = _boxOf('goods-price');
      await _put(tester, price, '4,5', typed: false);
      await nextStep(tester);
      expectMarked(tester, 'price', _s1);
      await _put(tester, price, '12,345.75', typed: true);
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(api.published.length, 1);
      expect(wireBodyOf(sentOne(api))['price'], 12345.75);
    });

    testWidgets('the box keeps its place while its sentence comes and goes (one editor, the keyboard stays)', (WidgetTester tester) async {
      await _stepThree(tester);
      final Finder price = _boxOf('goods-price');
      await tester.showKeyboard(price);
      final EditableTextState before = tester.state<EditableTextState>(find.descendant(of: find.byKey(const ValueKey<String>('goods-price')), matching: find.byType(EditableText)));
      await _put(tester, price, '10.000', typed: false);
      expect(_marks('price'), findsOneWidget);
      expect(tester.state<EditableTextState>(find.descendant(of: find.byKey(const ValueKey<String>('goods-price')), matching: find.byType(EditableText))), same(before), reason: 'the sentence came');
      await _put(tester, price, '10', typed: false);
      expect(_marks('price'), findsNothing);
      expect(tester.state<EditableTextState>(find.descendant(of: find.byKey(const ValueKey<String>('goods-price')), matching: find.byType(EditableText))), same(before), reason: 'the sentence went');
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------- G2 the quantity and the lowest order
  group('G2 THE QUANTITY AND THE LOWEST ORDER, of a measured unit (طن) and of a counted one (كيس)', () {
    testWidgets('a MEASURED unit: «1,500» is read, «4,5» «2،500» «1.234,5» are named, «2.500» is named (it was 2.5), «1.125» is read', (WidgetTester tester) async {
      await _stepThree(tester, unit: 'طن', quantity: '');
      for (final String key in <String>['goods-quantity', 'goods-min-order']) {
        final String id = key == 'goods-quantity' ? 'quantity' : 'minOrder';
        final Finder box = _boxOf(key);
        for (final bool typed in <bool>[true, false]) {
          final List<({String input, String? words})> rows = <({String input, String? words})>[
            (input: '1,500', words: null),
            (input: '4 500', words: null),
            (input: '1.125', words: null),
            (input: '0.500', words: null),
            (input: '4,5', words: _s1),
            (input: '2،500', words: _s1),
            (input: '1.234,5', words: _s1),
            (input: '2.500', words: _s6),
            (input: '10.000', words: _s6),
            (input: '1.2.3', words: _s3),
          ];
          for (final row in rows) {
            await _put(tester, box, row.input, typed: typed);
            expect(_text(tester, box), row.input, reason: '$key ${typed ? 'typed' : 'pasted'} «${row.input}»: the box keeps it');
            if (row.words == null) {
              expect(_marks(id), findsNothing, reason: '$key «${row.input}»');
            } else {
              expect(tester.widget<Text>(_marks(id)).data, row.words, reason: '$key «${row.input}»');
            }
          }
        }
      }
    });

    testWidgets('a COUNTED unit: «1,500» is read, «4,5» and «1.2.3» are named, «2.5» keeps IN-3\'s sentence (control)', (WidgetTester tester) async {
      await _stepThree(tester, quantity: '');
      for (final String key in <String>['goods-quantity', 'goods-min-order']) {
        final String id = key == 'goods-quantity' ? 'quantity' : 'minOrder';
        final Finder box = _boxOf(key);
        for (final bool typed in <bool>[true, false]) {
          for (final row in <({String input, String? marks, bool whole})>[
            (input: '1,500', marks: null, whole: false),
            (input: '4،500', marks: null, whole: false),
            (input: '4,5', marks: _s2, whole: false),
            (input: '1.2.3', marks: _s4, whole: false),
            (input: '1,000.5', marks: null, whole: true),
            (input: '2.5', marks: null, whole: true),
          ]) {
            await _put(tester, box, row.input, typed: typed);
            expect(_text(tester, box), row.input, reason: '$key «${row.input}»');
            if (row.marks == null) {
              expect(_marks(id), findsNothing, reason: '$key «${row.input}»');
            } else {
              expect(tester.widget<Text>(_marks(id)).data, row.marks, reason: '$key «${row.input}»');
            }
            expect(_whole(id), row.whole ? findsOneWidget : findsNothing, reason: '$key «${row.input}»: IN-3\'s sentence');
            if (row.whole) expect(tester.widget<Text>(_whole(id)).data, _bagsWhole);
          }
        }
      }
    });

    testWidgets('the total line reads a measured quantity as a measure: «1.125» tons at 10 riyals shows a total (a money kind would call it named and hide it); «2.500» is named and shows none', (WidgetTester tester) async {
      await _stepThree(tester, unit: 'طن', quantity: '');
      await _put(tester, _boxOf('goods-quantity'), '1.125', typed: false);
      await _put(tester, _boxOf('goods-price'), '10', typed: false);
      expect(_total, findsOneWidget, reason: '«1.125» is a quantity');
      await _put(tester, _boxOf('goods-quantity'), '2.500', typed: false);
      expect(_total, findsNothing, reason: '«2.500» is named: no total from a number the seller did not write');
      await _put(tester, _boxOf('goods-quantity'), '1,500', typed: false);
      expect(_total, findsOneWidget, reason: '«1,500» is read');
      expect(tester.widget<Text>(_total).data, contains('15,000'), reason: '1,500 tons at 10 riyals: the total says the number the seller wrote');
    });

    testWidgets('the total line reads a counted quantity written with «،» as the number it is: «4،500» sacks at 10 riyals is 45,000 (read as a measure it would be a mark and no quantity)', (WidgetTester tester) async {
      await _stepThree(tester, unit: 'كيس', quantity: '');
      await _put(tester, _boxOf('goods-quantity'), '4،500', typed: false);
      await _put(tester, _boxOf('goods-price'), '10', typed: false);
      expect(_marks('quantity'), findsNothing, reason: '«4،500» is read in a whole-number box');
      expect(_total, findsOneWidget, reason: 'the total shows');
      expect(tester.widget<Text>(_total).data, contains('45,000'), reason: '4500 sacks at 10 riyals');
    });

    testWidgets('a named quantity is refused at «التالي» with the box\'s words and a named lowest order after it; nothing is read as 45 or 25', (WidgetTester tester) async {
      await _stepThree(tester, unit: 'طن', quantity: '');
      await _put(tester, _boxOf('goods-quantity'), '4,5', typed: true);
      await nextStep(tester);
      expectMarked(tester, 'quantity', _s1);
      await _put(tester, _boxOf('goods-quantity'), '100', typed: true);
      await _put(tester, _boxOf('goods-min-order'), '2.500', typed: true);
      await nextStep(tester);
      expectMarked(tester, 'minOrder', _s6);
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------- G3 step 2
  group('G3 A QUESTION OF STEP 2 or 3, in the goods form, names what the box keeps and refuses it by name', () {
    testWidgets('an integer and a decimal question of a sale: «4,5» is refused with the NAMED sentence (not «أدخل رقمًا صحيحًا»), fixed it passes and is sent as the number', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      final Finder hours = find.descendant(of: scopeOf('excavator', _sale, 'operatingHours'), matching: find.byType(TextField));
      await _put(tester, hours, '4,5', typed: true);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('spec-marks-operatingHours'))).data, 'ساعات التشغيل: $_s2');
      await nextStep(tester);
      expectMarked(tester, 'spec:operatingHours', 'ساعات التشغيل: $_s2');
      expect(stepTwoTitle, findsOneWidget, reason: 'held on step 2: nothing was answered 45');
      await _put(tester, hours, '4,500', typed: true);
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: '«4,500» is 4500: the step goes on');
      expect(api.published, isEmpty);
    });

    testWidgets('the gate speaks for every row of the box: an integer, a measure and a «ريال» question, and the shared check keeps its own sentence for a text that is no number', (WidgetTester tester) async {
      const SpecField hours = SpecField(key: 'operatingHours', label: 'ساعات التشغيل', kind: SpecKind.integer, unit: 'ساعة', min: 0, max: 200000);
      const SpecField tons = SpecField(key: 'capacityTons', label: 'الحمولة', kind: SpecKind.decimal, unit: 'طن', min: 0, max: 1000);
      const SpecField deposit = SpecField(key: 'rentDeposit', label: _depositLabel, kind: SpecKind.decimal, unit: 'ريال', min: 0, max: 10000000);
      expect(listingAnswerProblem(hours, '4,5'), 'ساعات التشغيل: $_s2');
      expect(listingAnswerProblem(hours, '1.2.3'), 'ساعات التشغيل: $_s4');
      expect(listingAnswerProblem(hours, 4500), isNull, reason: 'a stored number is a number (the box keeps a readable text as a number, so a String is only ever a named one)');
      expect(listingAnswerProblem(hours, '10.000'), 'ساعات التشغيل: أدخل رقمًا صحيحًا بلا كسور', reason: 'IN-3\'s sentence, unchanged');
      expect(listingAnswerProblem(hours, 'abc'), 'ساعات التشغيل: أدخل رقمًا صحيحًا', reason: 'a text that is no number keeps the shared sentence');
      expect(listingAnswerProblem(tons, '4,5'), 'الحمولة: $_s1');
      expect(listingAnswerProblem(tons, '2.500'), 'الحمولة: $_s6');
      expect(listingAnswerProblem(tons, '1.2.3'), 'الحمولة: $_s3');
      expect(listingAnswerProblem(tons, 2.5), isNull, reason: 'a stored number is a number');
      expect(listingAnswerProblem(deposit, '10.000'), '$_depositLabel: $_s5');
      expect(listingAnswerProblem(deposit, 10.125), '$_depositLabel: $_s5', reason: 'a stored third decimal of a «ريال» question');
      expect(listingAnswerProblem(deposit, 10.5), isNull);
      expect(listingAnswerProblem(deposit, 10000), isNull);
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------- G4 the doors
  group('G4 A DRAFT AND AN EDIT: a draft holding a named price opens with its sentence and is refused at the send; an old row opens clean', () {
    testWidgets('a draft saved with «10.000» as its price: the sentence is there from the first frame, and «التالي» refuses it', (WidgetTester tester) async {
      await openGoodsForm(
        tester,
        draft: stepTwoDraft('cement', _sale, extra: <String, dynamic>{'unit': 'كيس', 'quantity': '10', 'price': '10.000'}),
        screen: kTallStep,
        openOnStep: 2,
      );
      expect(tester.widget<Text>(_marks('price')).data, _s5, reason: 'there at once: the box reads its own text at build');
      expect(_preview, findsNothing);
      await nextStep(tester);
      expectMarked(tester, 'price', _s5);
    });

    testWidgets('the same draft opened on the last step: the send is refused and the form takes the seller back to step 3, nothing written', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(
        tester,
        draft: stepTwoDraft('cement', _sale, extra: <String, dynamic>{'unit': 'كيس', 'quantity': '10', 'price': '10.000'}),
        screen: kTallStep,
        openOnStep: 4,
      );
      await sendForm(tester);
      expect(api.published, isEmpty, reason: 'nothing is sent while the price is named');
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget, reason: 'the form takes the seller back to it');
    });

    testWidgets('a saved good\'s price 10000 opens clean, with no sentence, as «10000»', (WidgetTester tester) async {
      await openGoodsForm(
        tester,
        existing: savedListing(type: 'cement', offer: _sale, unit: 'كيس', quantity: 10, price: 10000, priceUnit: ListingPriceUnit.perUnit),
        screen: kTallStep,
        openOnStep: 2,
      );
      expect(textOf(tester, 'goods-price'), '10000');
      expect(_marks('price'), findsNothing);
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------- G9 the limit
  group('G9 THE LIMIT is the reading\'s own unit: 15 digits and the point in a goods box, marks free, the whole text at most twice that', () {
    testWidgets('13 to 15 digits are KEPT and the gate refuses them; a 16th digit is refused; «1,234,567,890,123» is kept', (WidgetTester tester) async {
      await _stepThree(tester, unit: 'طن', quantity: '');
      final Finder price = _boxOf('goods-price');
      final Finder quantity = _boxOf('goods-quantity');
      await _put(tester, price, '1234567890123', typed: false);
      expect(_text(tester, price), '1234567890123', reason: '13 digits are kept (the box was cut at 12 by the field, and the gate then read a price a thousand times smaller)');
      await _put(tester, price, '1,234,567,890,123', typed: false);
      expect(_text(tester, price), '1,234,567,890,123', reason: '13 digits in 17 characters: marks are free');
      await _put(tester, price, '1234567890123456', typed: false);
      expect(_text(tester, price), '', reason: '16 digits: refused whole');
      await _put(tester, price, '1${' ' * 28}2', typed: false);
      expect(_text(tester, price), '1${' ' * 28}2', reason: '30 characters, two digits: the limit of twice 15');
      await _put(tester, price, '1${' ' * 29}2', typed: false);
      expect(_text(tester, price), '', reason: '31 characters: refused whole, however few the digits');
      await _put(tester, quantity, '1234567890123', typed: false);
      expect(_text(tester, quantity), '1234567890123');
      await nextStep(tester);
      expectMarked(tester, 'quantity', 'اكتب الكمية المتوفرة بالطن');
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------- G8 the gate and the box say the same
  group('G8 THE BOX, THE STEP-3 GATE AND THE SPEC GATE say the same words for every row', () {
    test('listingStepThreeProblems and listingNumberTextSentence, against the hand-written sentences', () {
      // (text, kind of box, sentence): a measured quantity (طن), a counted one (كيس), the price.
      final List<({String text, String unit, bool price, String words})> rows = <({String text, String unit, bool price, String words})>[
        (text: '4,5', unit: 'طن', price: false, words: _s1),
        (text: '4,5', unit: 'كيس', price: false, words: _s2),
        (text: '1.2.3', unit: 'طن', price: false, words: _s3),
        (text: '1.2.3', unit: 'كيس', price: false, words: _s4),
        (text: '2.500', unit: 'طن', price: false, words: _s6),
        (text: '4,5', unit: 'طن', price: true, words: _s1),
        (text: '1.2.3', unit: 'طن', price: true, words: _s3),
        (text: '10.000', unit: 'طن', price: true, words: _s5),
      ];
      for (final row in rows) {
        final List<ListingProblem> problems = listingStepThreeProblems(
          spec: kListingTypes['cement']!,
          offer: _sale,
          unit: row.unit,
          period: null,
          quantityText: row.price ? '10' : row.text,
          minOrderText: '',
          priceText: row.price ? row.text : '',
          specs: filledSpecs(kListingTypes['cement']!, _sale),
        );
        final String field = row.price ? ListingFieldIds.price : ListingFieldIds.quantity;
        expect(problems.where((ListingProblem p) => p.field == field).map((ListingProblem p) => p.message).toList(), <String>[row.words], reason: '«${row.text}» in ${row.unit}${row.price ? ' (the price)' : ''}');
      }
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------- G10, G11 publish
  group('G10 PUBLISH, «مبلغ التأمين» of a hire (a «ريال» question: its goods gate is the ONLY layer, the shared check reads «10.000» as 10)', () {
    testWidgets('«10.000» is named with the label, refused at «التالي», and nothing is written', (WidgetTester tester) async {
      final ApiWrites api = await _hireStepThree(tester);
      expect(_depositBox(), findsOneWidget);
      await _put(tester, _depositBox(), '10.000', typed: true);
      expect(_text(tester, _depositBox()), '10.000');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('spec-marks-rentDeposit'))).data, '$_depositLabel: $_s5');
      await nextStep(tester);
      expectMarked(tester, 'spec:rentDeposit', '$_depositLabel: $_s5');
      expect(find.text('الخطوة 3 من 5 — مدة الإيجار والسعر'), findsOneWidget, reason: 'held on step 3 (a hire\'s step 3 is «مدة الإيجار والسعر»)');
      expect(api.published, isEmpty);
    });

    testWidgets('a draft holding «10.000» as the deposit, opened on the last step: `_submit` writes nothing and the form goes back to step 3', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(
        tester,
        draft: stepTwoDraft('excavator', ListingOfferType.rent, specs: <String, dynamic>{'rentDeposit': '10.000'}),
        screen: kTallStep,
        openOnStep: 4,
      );
      await sendForm(tester);
      expect(api.published, isEmpty, reason: 'the shared check reads «10.000» as 10: only the goods gate refuses it');
      expect(find.text('الخطوة 3 من 5 — مدة الإيجار والسعر'), findsOneWidget);
    });

    testWidgets('«10,000» typed and pasted is read: the wire carries specs.rentDeposit 10000; «10.00» carries 10.0; the price «12,345.75» is 12345.75', (WidgetTester tester) async {
      for (final ({String text, bool typed, num wire}) row in <({String text, bool typed, num wire})>[
        (text: '10,000', typed: true, wire: 10000),
        (text: '10,000', typed: false, wire: 10000),
        (text: '10.00', typed: true, wire: 10.0),
      ]) {
        await tester.pumpWidget(const SizedBox());
        final ApiWrites api = await _hireStepThree(tester);
        await _put(tester, _boxOf('goods-price'), '12,345.75', typed: row.typed);
        await _put(tester, _depositBox(), row.text, typed: row.typed);
        expect(find.byKey(const ValueKey<String>('spec-marks-rentDeposit')), findsNothing, reason: '«${row.text}» is a number');
        await nextStep(tester, 2);
        await sendForm(tester);
        expect(api.published.length, 1, reason: '«${row.text}» ${row.typed ? 'typed' : 'pasted'}');
        final Map<String, dynamic> body = wireBodyOf(sentOne(api));
        expect((body['specs'] as Map<String, dynamic>)['rentDeposit'], row.wire, reason: '«${row.text}»');
        expect(body['price'], 12345.75);
      }
    });

    testWidgets('a stored deposit of 10.125 opens named and is refused at the send', (WidgetTester tester) async {
      final ApiWrites api = await _hireStepThree(tester, specs: <String, dynamic>{'rentDeposit': 10.125});
      expect(_text(tester, _depositBox()), '10.125');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('spec-marks-rentDeposit'))).data, '$_depositLabel: $_s5');
      await nextStep(tester);
      expectMarked(tester, 'spec:rentDeposit', '$_depositLabel: $_s5');
      expect(api.published, isEmpty);
    });
  });

  group('G11 PUBLISH, the other rows where the goods gate is the only layer', () {
    testWidgets('a measured quantity «2.500» typed: refused at «التالي»; the same text in a draft opened on the last step: nothing written (the shared check and the plan read it as 2.5)', (WidgetTester tester) async {
      await _stepThree(tester, unit: 'طن', quantity: '');
      await _put(tester, _boxOf('goods-quantity'), '2.500', typed: true);
      await nextStep(tester);
      expectMarked(tester, 'quantity', _s6);
      await tester.pumpWidget(const SizedBox());
      final ApiWrites api = await openGoodsForm(
        tester,
        draft: stepTwoDraft('cement', _sale, extra: <String, dynamic>{'unit': 'طن', 'quantity': '2.500'}),
        screen: kTallStep,
        openOnStep: 4,
      );
      await sendForm(tester);
      expect(api.published, isEmpty);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
    });

    testWidgets('an optional decimal question of a wish «1.500»: refused with the NAMED sentence and nothing written; «1,500» is read', (WidgetTester tester) async {
      // A wish asks every question as optional: the shared check passes the text «1.500» (it parses as 1.5), so only the goods line can refuse it.
      final SpecField tons = kListingTypes['mobileCrane']!.fields.firstWhere((SpecField f) => f.key == 'capacityTons');
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('mobileCrane', ListingOfferType.wantedBuy));
      final Finder box = find.descendant(of: scopeOf('mobileCrane', ListingOfferType.wantedBuy, 'capacityTons'), matching: find.byType(TextField));
      expect(box, findsOneWidget);
      await _put(tester, box, '1.500', typed: true);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('spec-marks-capacityTons'))).data, '${tons.label}: $_s6');
      await nextStep(tester);
      expectMarked(tester, 'spec:capacityTons', '${tons.label}: $_s6');
      expect(stepTwoTitle, findsOneWidget, reason: 'held on step 2: nothing was answered 1.5');
      await _put(tester, box, '1,500', typed: true);
      expect(find.byKey(const ValueKey<String>('spec-marks-capacityTons')), findsNothing);
      expect(api.published, isEmpty);
    });
  });
}
