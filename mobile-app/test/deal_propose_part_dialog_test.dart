// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE SELLER'S DIALOG FOR A GOOD TAKEN IN PARTS (goods PT2a; partial plan §3.1), DRAWN: «كم أخذ … من «…»؟», all that is free or a part,
// the amount box (the goods form's reader and red frame), what the yes does to the ad, what it does to the price, and what «تأكيد» answers.
// Every count is written here by hand from the plan's §4 table, never built with the app's own count words.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';

/// The name as the strip hands it to the dialog (isolated, `dealSaidName`).
const String _who = '\u2068سلطان\u2069';
const String _nb = '\u00A0';
const String _closes = 'سيُغلق الإعلان، ويُطلب من $_who تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.';
String _part(String left, String taken) =>
    'يبقى إعلانك معروضًا بالباقي ($left)، ويُطلب من $_who تأكيد أنه أخذ $taken ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.';
const String _clearsNote = 'سعرك الحالي لا يُحسب لكل وحدة، فسيظهر الباقي بـ«السعر عند الطلب» حتى تعدّل السعر من «عروضي».';
const String _textNote = 'سعرك مكتوب بكلماتك، فسيظهر الباقي بـ«السعر عند الطلب» حتى تعدّل السعر من «عروضي».';

DealCandidate _sacks(
        {double? free = 500, double? quantity = 500, bool clears = false, bool isText = false, String title = 'أسمنت مقاوم'}) =>
    DealCandidate(
      thing: DealThing.good,
      advertId: 'g-1',
      title: title,
      wholeOnly: false,
      free: free,
      quantity: quantity,
      unitKey: 'كيس',
      decimals: 0,
      priceClears: clears,
      priceIsText: isText,
    );

DealCandidate _tons({double free = 2.5, double quantity = 2.5}) => DealCandidate(
      thing: DealThing.good,
      advertId: 'g-2',
      title: 'رمل أحمر',
      wholeOnly: false,
      free: free,
      quantity: quantity,
      unitKey: 'طن',
      decimals: 3,
    );

/// The face the drawn cases run at: 3 is 360 dp across, 2.625 the Pixel 6's 411 dp (the same 1080 px).
double _dpr = 3;

Finder _key(String k) => find.byKey(ValueKey<String>(k));

class _Opened {
  DealProposal? said;
  bool answered = false;
}

Future<_Opened> _open(WidgetTester tester, List<DealCandidate> ads) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = _dpr;
  addTearDown(tester.view.reset);
  final _Opened o = _Opened();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
      home: Scaffold(
        body: Builder(
          builder: (BuildContext context) => TextButton(
            key: const ValueKey<String>('open'),
            onPressed: () async {
              o.said = await showDealProposeDialog(context, name: _who, candidates: ads);
              o.answered = true;
            },
            child: const Text('open'),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(_key('open'));
  await tester.pumpAndSettle();
  return o;
}

Future<void> _type(WidgetTester tester, String text) async {
  await tester.enterText(find.descendant(of: _key('dealDialogAmount'), matching: find.byType(EditableText)), text);
  await tester.pump();
}

Future<void> _confirm(WidgetTester tester) async {
  await tester.tap(_key('dealDialogConfirm'));
  await tester.pumpAndSettle();
}

String? _error(WidgetTester tester) {
  final Finder f = _key('dealDialogAmountError');
  return f.evaluate().isEmpty ? null : (tester.widget(f) as Text).data;
}

String? _body(WidgetTester tester) {
  final Finder f = _key('dealDialogBody');
  return f.evaluate().isEmpty ? null : (tester.widget(f) as Text).data;
}

void main() {
  group('which ads are asked how much', () {
    test('a good taken in parts with some free and a stock: asked; any clause missing: as before', () {
      expect(dealAsksHowMuch(_sacks()), isTrue);
      expect(dealAsksHowMuch(const DealCandidate(advertId: 'a-1', title: 'فيلا')), isFalse, reason: 'a property');
      expect(dealAsksHowMuch(const DealCandidate(thing: DealThing.good, advertId: 'g', title: 'خلاطة')), isFalse,
          reason: 'a good taken whole');
      expect(dealAsksHowMuch(const DealCandidate(thing: DealThing.good, advertId: 'g', title: 'x', wholeOnly: true, free: 5, quantity: 5)),
          isFalse,
          reason: 'wholeOnly wins over the numbers');
      expect(dealAsksHowMuch(_sacks(free: null)), isFalse, reason: 'nothing free said');
      expect(dealAsksHowMuch(_sacks(free: 0)), isFalse, reason: 'nothing free');
      expect(dealAsksHowMuch(_sacks(quantity: null)), isFalse, reason: 'a server before goods PT2a sends no stock');
      expect(dealAsksHowMuch(_sacks(quantity: 0)), isFalse);
      expect(dealAsksHowMuch(const DealCandidate(advertId: 'a', title: 'x', wholeOnly: false, free: 5, quantity: 5)), isFalse,
          reason: 'a property never, whatever it carries');
    });
  });

  // E1 (12 Dec 2026): the dialog froze at the Pixel 6's 411 dp while every case here passed at 360 dp. Every case runs at both faces.
  for (final (String face, double dpr) in <(String, double)>[('360 dp', 3), ('411 dp, the Pixel 6', 2.625)]) {
    group('drawn at $face', () {
      setUp(() => _dpr = dpr);
      testWidgets('AS BEFORE, word for word: a property, a good taken whole, a good from a server that sends no stock',
          (WidgetTester tester) async {
        for (final DealCandidate ad in <DealCandidate>[
          const DealCandidate(advertId: 'a-1', title: 'فيلا في النرجس'),
          const DealCandidate(thing: DealThing.good, advertId: 'g-9', title: 'فيلا في النرجس'),
          _sacks(quantity: null, title: 'فيلا في النرجس'),
        ]) {
          final _Opened o = await _open(tester, <DealCandidate>[ad]);
          expect(find.text('«فيلا في النرجس»'), findsOneWidget, reason: 'the ad on a line of its own');
          expect(_body(tester), _closes);
          expect(_key('dealDialogHowMuch'), findsNothing);
          expect(_key('dealDialogAmountAll'), findsNothing);
          expect(_key('dealDialogAmountPart'), findsNothing);
          expect(_key('dealDialogAmount'), findsNothing);
          await _confirm(tester);
          expect(o.answered, isTrue);
          expect(o.said?.pick.advertId, ad.advertId);
          expect(o.said?.quantity, isNull, reason: 'no amount for an ad that takes none');
        }
      });

      testWidgets('ALL OF IT, nothing held by another buyer: «الكمية كلها (500 كيس)», the ad closes, no price note; «تأكيد» answers 500',
          (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_sacks(clears: true)]);
        expect(find.text('تأكيد أخذ السلعة'), findsOneWidget);
        expect(find.text('كم أخذ $_who من «أسمنت مقاوم»؟'), findsOneWidget);
        expect(find.text('«أسمنت مقاوم»'), findsNothing, reason: 'the question names the ad');
        expect(find.text('الكمية كلها (500$_nbكيس)'), findsOneWidget);
        expect(find.text('جزء منها'), findsOneWidget);
        expect(_key('dealDialogAmount'), findsNothing, reason: 'no box until «جزء منها»');
        expect(_body(tester), _closes);
        expect(_key('dealDialogPriceNote'), findsNothing, reason: 'the ad closes: what is left of its price says nothing');
        await _confirm(tester);
        expect(o.said?.pick.advertId, 'g-1');
        expect(o.said?.quantity, 500);
      });

      testWidgets('ALL THAT IS FREE while another buyer holds some: «كل المتوفر الآن (380 كيسًا)», 120 left, the price note; answers 380',
          (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_sacks(free: 380, clears: true)]);
        expect(find.text('كل المتوفر الآن (380$_nbكيسًا)'), findsOneWidget);
        expect(find.text('الكمية كلها (380$_nbكيسًا)'), findsNothing);
        expect(_body(tester), _part('120$_nbكيسًا', '380$_nbكيسًا'));
        expect(find.text(_clearsNote), findsOneWidget);
        await _confirm(tester);
        expect(o.said?.quantity, 380);
      });

      testWidgets('A PART while another buyer holds some: the box says what is free, not what the good has; more than is free is refused',
          (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_sacks(free: 380)]);
        await tester.tap(_key('dealDialogAmountPart'));
        await tester.pump();
        expect(find.text('المتوفر الآن 380\u00A0كيسًا، ويبقى الباقي معروضًا في إعلانك.'), findsOneWidget);
        await _type(tester, '400');
        await _confirm(tester);
        expect(_error(tester), 'الكمية أكبر من المتوفر الآن (380\u00A0كيسًا)',
            reason: '400 is less than the 500 the good has, more than the 380 free');
        expect(o.answered, isFalse);
        await _type(tester, '380');
        expect(_body(tester), _part('120\u00A0كيسًا', '380\u00A0كيسًا'), reason: 'all that is free leaves what the other buyer holds');
        await _type(tester, '.');
        await _confirm(tester);
        expect(_error(tester), 'اكتب الكمية التي أخذها', reason: 'a lone point is no number');
      });

      testWidgets('A PART: the box, its unit and what is free; every refusal in the red frame, cleared by typing; 2 leaves 498; 500 closes',
          (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_sacks()]);
        await tester.tap(_key('dealDialogAmountPart'));
        await tester.pump();
        expect(find.text('الكمية التي أخذها'), findsOneWidget);
        expect(find.text('المتوفر الآن 500$_nbكيس، ويبقى الباقي معروضًا في إعلانك.'), findsOneWidget);
        expect(find.descendant(of: _key('dealDialogAmount'), matching: find.text('كيس')), findsOneWidget, reason: 'the unit is the pill');
        expect(tester.widget<EditableText>(find.descendant(of: _key('dealDialogAmount'), matching: find.byType(EditableText))).keyboardType,
            const TextInputType.numberWithOptions(decimal: false),
            reason: 'a counted unit: whole numbers');
        expect(_body(tester), isNull, reason: 'nothing to say of an empty box');
        expect(_error(tester), isNull, reason: 'no mark before «تأكيد»');

        final List<(String, String)> refused = <(String, String)>[
          ('', 'اكتب الكمية التي أخذها'),
          ('0', 'اكتب كمية أكبر من صفر'),
          ('2.5', 'اكتب العدد بلا كسور'),
          ('4,5', 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500'),
          ('1.2.3', 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500'),
          ('501', 'الكمية أكبر من المتوفر الآن (500$_nbكيس)'),
        ];
        for (final (String text, String says) in refused) {
          await _type(tester, text);
          expect(_error(tester), isNull, reason: 'typing clears the mark («$text»)');
          await _confirm(tester);
          expect(_error(tester), says, reason: '«$text»');
          expect(o.answered, isFalse, reason: '«$text» is not sent');
          expect(_body(tester), isNull, reason: '«$text» is no amount to describe');
        }

        await _type(tester, '2');
        expect(_error(tester), isNull);
        expect(_body(tester), _part('498$_nbكيسًا', 'كيسين'));
        await _type(tester, '500');
        expect(_body(tester), _closes, reason: 'all the good has: the ad closes');
        await _type(tester, '2');
        await _confirm(tester);
        expect(o.said?.quantity, 2);
      });

      testWidgets('A MEASURED UNIT: the decimal keyboard, «0.5» leaves «طنان»; «2.500» is asked about, as the form asks',
          (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_tons()]);
        expect(find.text('الكمية كلها (2.5$_nbطن)'), findsOneWidget);
        await tester.tap(_key('dealDialogAmountPart'));
        await tester.pump();
        expect(tester.widget<EditableText>(find.descendant(of: _key('dealDialogAmount'), matching: find.byType(EditableText))).keyboardType,
            const TextInputType.numberWithOptions(decimal: true));
        await _type(tester, '2.500');
        await _confirm(tester);
        expect(_error(tester), 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف');
        await _type(tester, '0.5');
        expect(_body(tester), _part('طنان', '0.5$_nbطن'));
        await _confirm(tester);
        expect(o.said?.quantity, 0.5);
      });

      testWidgets('THE PRICE NOTE: a price in words says so before a price that is not per unit; neither under a body that closes',
          (WidgetTester tester) async {
        await _open(tester, <DealCandidate>[_sacks(free: 380, clears: true, isText: true)]);
        expect(find.text(_textNote), findsOneWidget);
        expect(find.text(_clearsNote), findsNothing);
        await tester.tap(_key('dealDialogAmountPart'));
        await tester.pump();
        expect(_key('dealDialogPriceNote'), findsNothing, reason: 'no amount yet');
        await _type(tester, '380');
        expect(find.text(_textNote), findsOneWidget);
      });

      testWidgets('NO NOTE for a price per unit, which stays', (WidgetTester tester) async {
        await _open(tester, <DealCandidate>[_sacks(free: 380)]);
        expect(_body(tester), _part('120$_nbكيسًا', '380$_nbكيسًا'));
        expect(_key('dealDialogPriceNote'), findsNothing);
      });

      testWidgets('TWO ADS: a pick asks as its own ad asks, and a pick starts again from all that is free with an empty box',
          (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_sacks(), const DealCandidate(advertId: 'a-1', title: 'فيلا')]);
        expect(find.text('اختر الإعلان الذي اتفقتما عليه'), findsOneWidget);
        expect(find.text('كم أخذ $_who من «أسمنت مقاوم»؟'), findsOneWidget, reason: 'the first, the newest contact, is chosen');
        await tester.tap(_key('dealDialogAmountPart'));
        await tester.pump();
        await _type(tester, '0');
        await _confirm(tester);
        expect(_error(tester), 'اكتب كمية أكبر من صفر', reason: 'CONTROL: marked, still open');

        await tester.tap(_key('dealDialogPick-1'));
        await tester.pump();
        expect(find.text('تأكيد أخذ العقار'), findsOneWidget);
        expect(_key('dealDialogHowMuch'), findsNothing, reason: 'a property is asked as before');
        expect(_key('dealDialogAmount'), findsNothing);
        expect(_body(tester), _closes);

        await tester.tap(_key('dealDialogPick-0'));
        await tester.pump();
        expect(_key('dealDialogAmount'), findsNothing, reason: 'back to all that is free');
        expect(_body(tester), _closes);
        await tester.tap(_key('dealDialogAmountPart'));
        await tester.pump();
        expect(
            tester.widget<EditableText>(find.descendant(of: _key('dealDialogAmount'), matching: find.byType(EditableText))).controller.text,
            '',
            reason: 'the box starts empty');
        expect(_error(tester), isNull, reason: 'and unmarked');

        await tester.tap(_key('dealDialogPick-1'));
        await tester.pump();
        await _confirm(tester);
        expect(o.said?.pick.advertId, 'a-1');
        expect(o.said?.quantity, isNull);
      });

      testWidgets('«جزء منها» then «الكمية كلها» again: all that is free is sent, whatever the box held', (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_sacks(free: 380)]);
        await tester.tap(_key('dealDialogAmountPart'));
        await tester.pump();
        await _type(tester, '7');
        await tester.tap(_key('dealDialogAmountAll'));
        await tester.pump();
        expect(_key('dealDialogAmount'), findsNothing);
        expect(_body(tester), _part('120$_nbكيسًا', '380$_nbكيسًا'));
        await _confirm(tester);
        expect(o.said?.quantity, 380);
      });

      testWidgets('«رجوع» answers nothing', (WidgetTester tester) async {
        final _Opened o = await _open(tester, <DealCandidate>[_sacks()]);
        await tester.tap(_key('dealDialogBack'));
        await tester.pumpAndSettle();
        expect(o.answered, isTrue);
        expect(o.said, isNull);
      });
    });
  }
}
