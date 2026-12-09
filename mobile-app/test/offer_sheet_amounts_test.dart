// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B1a (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»): the offer sheet's four boxes of riyals (the total, a part, a
// milestone's price, and the total of «حدد السعر») keep what they cannot read, name it under the box, and do NOT send. Where the boxes used to turn
// «4,5» into 45, «10.5» into 105 and «4500.50» into 450,050, and to send it.
//
// Every send assertion is a COUNT (`onSend` called 0 times), never «the value is empty»: a named box that read as empty would still be a send of a priceless
// offer. Every sentence is written out here by hand, the owner's words byte for byte, never read back from the code. Phone face 1080x2400 @2.625, and a
// 320 dp and a 360 dp phone at text x1.3 for the sentence fit.
//
// Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are 1s, 3s and the like).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/quotes/set_price.dart' show kSetDatesSend, kSetPriceSend;

const String _message = 'أنفذ العمل خلال شهر بجودة عالية';
const String _s1 = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
const String _s2 = 'اكتب المبلغ بالأرقام فقط';
const String _s3 = 'اكتب مبلغًا من 0 إلى 100,000,000 ريال';
const String _s4 = 'اكتب مبلغًا من 1 إلى 100,000,000 ريال';
const String _pricedNote = 'بعد الإرسال لا يُعدَّل العرض إلا من مساره: سعر جديد، وتحديث التفاصيل';
const String _pricelessNote = 'بعد الإرسال لا يُعدَّل العرض إلا من مساره: حدد السعر، وتحديث التفاصيل';
const String _needTotal = 'اكتب السعر الإجمالي، أو اختر سعر بالبنود';

Finder _k(String key) => find.byKey(ValueKey<String>(key));

QuoteSheetValues _values({
  num total = 0,
  QuotePriceMode mode = QuotePriceMode.total,
  List<QuotePriceLine>? lines,
  String startsOn = '',
  String endsOn = '',
  List<ProposedStage> stages = const <ProposedStage>[],
}) =>
    QuoteSheetValues(
      message: _message,
      total: total,
      mode: mode,
      lines: lines ?? <QuotePriceLine>[],
      startsOn: startsOn,
      endsOn: endsOn,
      stages: stages,
    );

List<QuotePriceLine> _twoParts([num a = 0, num b = 0]) =>
    <QuotePriceLine>[QuotePriceLine(label: 'المصنعية', amount: a), QuotePriceLine(label: 'المواد', amount: b)];

QuoteSheetValues _withStage({num total = 90000, num stage = 0}) => _values(
      total: total,
      startsOn: '2026-12-01',
      endsOn: '2026-12-31',
      stages: <ProposedStage>[ProposedStage(id: 'p1', title: 'الأساسات', amount: stage, endsOn: '2026-12-15')],
    );

AskedService _project({num budgetMin = 20000, num budgetMax = 40000}) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000ee03',
      'customerPhone': '',
      'date': '2026-09-24T10:00:00.000Z',
      'serviceDetails': 'ترميم مطبخ',
      'status': 'open',
      'isOpen': true,
      'services': <String>['سباكة'],
      'budgetMin': budgetMin,
      'budgetMax': budgetMax,
    });

/// An offer sent with NO price and its period standing: the one «حدد السعر» is given to.
ServiceApplication _pricelessOffer() => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1',
      'contractorPhone': '+966552160052',
      'status': 'pending',
      'price': 0,
      'filedPrice': 0,
      'message': 'عرض',
      'date': '2026-10-25T10:00:00.000Z',
      'negotiation': 'none',
      'rounds': <Map<String, dynamic>>[],
      'durationDays': 0,
      'priceMode': 'total',
      'startsOn': '2026-12-01',
      'endsOn': '2026-12-31',
    });

/// An offer whose PRICE stands and whose dates do not: «حدد السعر» then sets the dates alone, and no box of riyals is drawn (the price is not owed).
ServiceApplication _pricedOfferNoDates() => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-2',
      'contractorPhone': '+966552160052',
      'status': 'pending',
      'price': 40000,
      'filedPrice': 40000,
      'message': 'عرض',
      'date': '2026-10-25T10:00:00.000Z',
      'negotiation': 'none',
      'rounds': <Map<String, dynamic>>[],
      'durationDays': 0,
      'priceMode': 'total',
    });

Future<List<QuoteSheetValues>> _open(
  WidgetTester tester, {
  QuoteSheetValues? initial,
  AskedService? project,
  QuoteSheetMode mode = QuoteSheetMode.send,
  ServiceApplication? offer,
  bool stuck = false,
  Size window = const Size(1080, 2400),
  double ratio = 2.625,
  double scale = 1,
  Future<void> Function(QuoteSheetValues)? sendWith,
}) async {
  tester.view.physicalSize = window;
  tester.view.devicePixelRatio = ratio;
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final List<QuoteSheetValues> sent = <QuoteSheetValues>[];
  final QuoteSheetValues start = initial ?? _values();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: Align(
            alignment: Alignment.bottomCenter,
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: window.height / ratio * 0.95),
              child: QuoteFormSheet(
                initial: start,
                today: '2026-11-24',
                project: project,
                mode: mode,
                offer: offer,
                refusedAlready: stuck ? (QuoteSheetValues _) => true : null,
                onSend: (QuoteSheetValues v) async {
                  sent.add(v);
                  if (sendWith != null) await sendWith(v);
                },
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return sent;
}

String _box(WidgetTester tester, String key) => tester.widget<TextField>(_k(key)).controller!.text;

/// [text] pasted into the box (replacing what it holds), through its formatter.
Future<void> _paste(WidgetTester tester, String key, String text) async {
  await tester.ensureVisible(_k(key));
  await tester.enterText(_k(key), text);
  await tester.pump();
}

/// [keys] typed one by one at the end of what the box holds, each key handed to the field as the keyboard hands it.
Future<void> _type(WidgetTester tester, String key, String keys) async {
  await _paste(tester, key, '');
  for (final int rune in keys.runes) {
    final String next = _box(tester, key) + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// One of the two choices at the top of the price section («سعر إجمالي», «سعر بالبنود»), scrolled into view first: a tap on a scrolled-off choice misses.
Future<void> _pick(WidgetTester tester, String label) async {
  await tester.ensureVisible(find.text(label));
  await tester.tap(find.text(label));
  await tester.pump();
}

Future<void> _send(WidgetTester tester, {String label = 'إرسال العرض'}) async {
  await tester.tap(find.text(label));
  await tester.pump();
  // «تحديد السعر» / «تحديد المواعيد» asks first (the walk of 7 Dec 2026, N2): answered «إرسال» here, so a test of what is SENT stays one; the
  // confirm's own pins (what it says, «تعديل» sends nothing) are in set_price_sheet_test.dart.
  final Finder confirm = find.byKey(const ValueKey<String>('setPriceConfirmSend'));
  if (confirm.evaluate().isNotEmpty) {
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(confirm);
    await tester.pump();
  }
}

/// After a send that went: the ✓ held and the sheet closed, so the test ends with no timer left.
Future<void> _sentAndClosed(WidgetTester tester) async {
  await tester.pump(const Duration(milliseconds: 400));
  await tester.pump(const Duration(milliseconds: 1400));
  await tester.pump(const Duration(milliseconds: 400));
}

String? _sentence(WidgetTester tester, String boxId) {
  final Finder f = _k('quote-amount-sentence-$boxId');
  return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
}

String _summary(WidgetTester tester) => tester.widget<Text>(_k('quote-summary')).data!;

/// The rows every K1 box is held to: what is pasted, what the box then shows, and the owner's sentence for it.
const List<(String, String, String)> _rows = <(String, String, String)>[
  ('4,5', '4,5', _s1),
  ('10,5', '10,5', _s1),
  ('4،5', '4،5', _s1),
  ('10.5', '10.5', _s1),
  ('4500.50', '4500.50', _s1),
  ('٤٥٠٠٫٥', '4500.5', _s1),
  ('۴۵۰۰٫۵', '4500.5', _s1),
  ('10.000', '10.000', _s1),
  ('1.000.000', '1.000.000', _s1),
  ('4,500.00', '4,500.00', _s1),
  ('4500.0', '4500.0', _s1),
  ('.', '.', _s1),
  (',000', ',000', _s1),
  ('abc', 'abc', _s2),
  ('SAR', 'SAR', _s2),
  ('ريال', 'ريال', _s2),
  ('ريال سعودي', 'ريال سعودي', _s2),
  ('4500 ر س', '4500 ر س', _s2),
  // AMOUNT-BIDI-DRAW (9 Dec 2026): read 4500 but drawn «500 4» (a space after an Arabic word, after a right-to-left mark), and «0054» (a direction override).
  ('ريال 4 500', 'ريال 4 500', _s1),
  ('\u200F4 500', '\u200F4 500', _s1),
  ('\u202E4500', '\u202E4500', _s2),
];

/// The four boxes of riyals (shared by the groups H1 and H2): where each is, the sentence id under it, how its sheet opens (on [price] in the box), and what sends it.
final List<({String name, String key, String id, Future<List<QuoteSheetValues>> Function(WidgetTester, num) open, String send})> _boxCases =
    <({String name, String key, String id, Future<List<QuoteSheetValues>> Function(WidgetTester, num) open, String send})>[
  (
    name: 'the total',
    key: 'quote-total',
    id: 'total',
    open: (WidgetTester t, num price) => _open(t, initial: _values(total: price)),
    send: 'إرسال العرض',
  ),
  (
    name: 'a part',
    key: 'quote-line-amount-0',
    id: 'line:l1',
    open: (WidgetTester t, num price) => _open(t, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(price, 0))),
    send: 'إرسال العرض',
  ),
  (
    name: 'a stage price',
    key: 'stage-amount-0',
    id: 'stage:p1',
    open: (WidgetTester t, num price) => _open(t, initial: _withStage(stage: price)),
    send: 'إرسال العرض',
  ),
  (
    name: '«حدد السعر»\'s total',
    key: 'quote-total',
    id: 'total',
    open: (WidgetTester t, num price) => _open(
          t,
          initial: QuoteSheetValues(total: price, startsOn: '2026-12-01', endsOn: '2026-12-31', lines: const <QuotePriceLine>[]),
          mode: QuoteSheetMode.setPrice,
          offer: _pricelessOffer(),
        ),
    send: kSetPriceSend,
  ),
];

void main() {
  group('THE TOTAL of a first send: kept, named, not sent', () {
    testWidgets('O2 EVERY ROW: what the box shows, the owner\'s sentence under it and once in the footer after a send, the footer\'s price «—», and onSend called 0 times',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      for (final (String pasted, String shown, String sentence) in _rows) {
        await _paste(tester, 'quote-total', '');
        await _paste(tester, 'quote-total', pasted);
        expect(_box(tester, 'quote-total'), shown, reason: '«$pasted»: kept as typed, folded, never turned into another number');
        expect(_sentence(tester, 'total'), sentence, reason: '«$pasted»: the sentence is live under the box');
        expect(find.text(sentence), findsOneWidget, reason: '«$pasted»: one sentence in view');
        expect(_summary(tester), '—', reason: '«$pasted»: the price is not «السعر بعد المعاينة» and not a number');
        await _send(tester);
        expect(sent.length, 0, reason: '«$pasted»: nothing was sent');
        expect(find.text(sentence), findsOneWidget, reason: '«$pasted»: after the send the footer says it, and the box\'s own copy is hidden (R48)');
        expect(_sentence(tester, 'total'), isNull, reason: '«$pasted»: the box\'s own copy hides while the footer says it');
        expect(find.text(_needTotal), findsNothing, reason: '«$pasted»: the named sentence comes before «اكتب السعر الإجمالي»');
      }
      expect(sent.length, 0);
    });

    testWidgets('O16 ONE SENTENCE IN VIEW: the footer\'s refusal hides the box\'s own copy, and the first edit clears the footer and brings the box\'s copy back',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      await _paste(tester, 'quote-total', '10.5');
      expect(find.text(_s1), findsOneWidget);
      expect(_sentence(tester, 'total'), _s1);
      await _send(tester);
      expect(find.text(_s1), findsOneWidget, reason: 'the footer only');
      expect(_sentence(tester, 'total'), isNull);
      await _paste(tester, 'quote-total', '10.55');
      expect(find.text(_s1), findsOneWidget, reason: 'the footer cleared by the edit; the box says it again');
      expect(_sentence(tester, 'total'), _s1);
      expect(sent.length, 0);
    });

    testWidgets('OVER RANGE where 0 is valid says «من 0»: 100,000,001 and 13 digits; 100,000,000 itself is a price', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      for (final String over in <String>['100000001', '1111111111111', '100,000,001']) {
        await _paste(tester, 'quote-total', over);
        expect(_sentence(tester, 'total'), _s3, reason: '«$over»');
        await _send(tester);
        expect(sent.length, 0, reason: '«$over» is not sent');
        expect(find.text(_s3), findsOneWidget);
      }
      await _paste(tester, 'quote-total', '100000000');
      expect(_box(tester, 'quote-total'), '100,000,000');
      expect(_sentence(tester, 'total'), isNull, reason: 'the ceiling itself is a price');
    });

    testWidgets('N1 A REFUSED PASTE INTO AN EMPTY TOTAL never becomes a priceless offer: 13 digits, a word, «SAR» alone, and a paste of 19 digits; 0 sends each',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      for (final String pasted in <String>['1111111111111', 'سعر الخدمة', 'SAR', '9999999999999999999', '7' * 25]) {
        await _paste(tester, 'quote-total', pasted);
        await _send(tester);
        expect(sent.length, 0, reason: '«$pasted»: a priceless offer would be a send of nothing the person meant');
        expect(_summary(tester), '—');
      }
    });

    testWidgets('CONTROLS: «38000» is «38,000» and goes as 38000, in Arabic-Indic and Persian digits too; an empty total still sends priceless; a unit word is skipped',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      await _paste(tester, 'quote-total', '38000');
      expect(_box(tester, 'quote-total'), '38,000');
      expect(_sentence(tester, 'total'), isNull);
      expect(_summary(tester), '38,000 ريال');
      await _paste(tester, 'quote-total', '٣٨٠٠٠');
      expect(_box(tester, 'quote-total'), '38,000');
      await _paste(tester, 'quote-total', '۳۸۰۰۰');
      expect(_box(tester, 'quote-total'), '38,000');
      await _paste(tester, 'quote-total', 'SAR 4,500');
      expect(_box(tester, 'quote-total'), 'SAR 4,500', reason: 'a unit word is kept as typed and read');
      expect(_sentence(tester, 'total'), isNull);
      expect(_summary(tester), '4,500 ريال');
      await _paste(tester, 'quote-total', '38,000 ريال');
      await _send(tester);
      expect(sent.length, 1);
      expect(sent.single.total, 38000);
      expect(sent.single.price, 38000);
      await _sentAndClosed(tester);
    });

    testWidgets('O17 CONTROL: a blank total still sends, priceless (the honest «السعر بعد المعاينة»)', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      expect(_summary(tester), 'السعر بعد المعاينة');
      await _send(tester);
      expect(sent.length, 1);
      expect(sent.single.price, 0);
      await _sentAndClosed(tester);
    });

    testWidgets('«0» typed is a number (0), and is not named', (WidgetTester tester) async {
      await _open(tester);
      await _paste(tester, 'quote-total', '0');
      expect(_box(tester, 'quote-total'), '0');
      expect(_sentence(tester, 'total'), isNull);
    });

    testWidgets('O11 A PERSIAN-DIGIT ROW TYPED KEY BY KEY into the total: «۴۵۰۰٫۵» ends «4,500.5» and is named; «۳۸۰۰۰» ends «38,000» and reads', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      await _type(tester, 'quote-total', '۴۵۰۰٫۵');
      expect(_box(tester, 'quote-total'), '4,500.5');
      expect(_sentence(tester, 'total'), _s1);
      await _send(tester);
      expect(sent.length, 0);
      await _type(tester, 'quote-total', '۳۸۰۰۰');
      expect(_box(tester, 'quote-total'), '38,000');
      expect(_sentence(tester, 'total'), isNull);
    });

    testWidgets('O1 H1 KEY BY KEY, a typed point is kept: «4500.5» ends «4,500.5» and «10.5» ends «10.5», named (today 45,005 and 105)', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      await _type(tester, 'quote-total', '4500.5');
      expect(_box(tester, 'quote-total'), '4,500.5');
      expect(_sentence(tester, 'total'), _s1);
      await _type(tester, 'quote-total', '10.5');
      expect(_box(tester, 'quote-total'), '10.5');
      await _send(tester);
      expect(sent.length, 0);
    });
  });

  group('A PART of the offer', () {
    testWidgets('O5 EVERY ROW in a part box beside a priced one, in «سعر بالبنود»: named, the sentence under the whole row, 0 sends, and the offer does NOT go for the other parts\' sum (M1)',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(10000, 0)));
      for (final (String pasted, String shown, String sentence) in _rows) {
        await _paste(tester, 'quote-line-amount-1', '');
        await _paste(tester, 'quote-line-amount-1', pasted);
        expect(_box(tester, 'quote-line-amount-1'), shown, reason: '«$pasted»');
        expect(_sentence(tester, 'line:l2'), sentence, reason: '«$pasted»');
        await _send(tester);
        expect(sent.length, 0, reason: '«$pasted»: the offer must not go for the other part\'s 10,000');
        expect(find.text(sentence), findsOneWidget, reason: '«$pasted»: one sentence in view');
      }
    });

    testWidgets('O21 A NAMED OPTIONAL PART in «سعر إجمالي» (parts are optional there) is not an unpriced row: it refuses the send and does not disappear',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(total: 20000, lines: _twoParts(20000, 0)));
      await _paste(tester, 'quote-line-amount-1', '10.5');
      await _send(tester);
      expect(sent.length, 0, reason: 'a part the box could not read is not a row left out');
      expect(_box(tester, 'quote-line-amount-1'), '10.5');
      expect(find.text(_s1), findsOneWidget);
      expect(_summary(tester), '20,000 ريال', reason: 'the price is the typed total, which reads: the footer does not say «—»');
      await _paste(tester, 'quote-line-amount-1', '');
      await _send(tester);
      expect(sent.length, 1, reason: 'CONTROL: the part blank again is a row left out, and the offer goes');
      await _sentAndClosed(tester);
    });

    testWidgets('OVER RANGE in a part says «من 0» (0 is valid there: a row left out)', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(10000, 0)));
      await _paste(tester, 'quote-line-amount-0', '100000001');
      expect(_sentence(tester, 'line:l1'), _s3);
      await _send(tester);
      expect(sent.length, 0);
    });

    testWidgets('A PERSIAN-DIGIT ROW TYPED KEY BY KEY into a part: «۴۵۰۰٫۵» is named, «۸۰۰۰» is «8,000»', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(10000, 0)));
      await _type(tester, 'quote-line-amount-1', '۴۵۰۰٫۵');
      expect(_box(tester, 'quote-line-amount-1'), '4,500.5');
      expect(_sentence(tester, 'line:l2'), _s1);
      await _send(tester);
      expect(sent.length, 0);
      await _type(tester, 'quote-line-amount-1', '۸۰۰۰');
      expect(_box(tester, 'quote-line-amount-1'), '8,000');
      await _send(tester);
      expect(sent.length, 1);
      expect(sent.single.price, 18000);
      await _sentAndClosed(tester);
    });
  });

  group('A MILESTONE\'S PRICE', () {
    testWidgets('EVERY ROW in a stage box: named, the sentence under it, 0 sends; over range says «من 1» (0 is refused there)', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _withStage());
      for (final (String pasted, String shown, String sentence) in _rows) {
        await _paste(tester, 'stage-amount-0', '');
        await _paste(tester, 'stage-amount-0', pasted);
        expect(_box(tester, 'stage-amount-0'), shown, reason: '«$pasted»');
        expect(_sentence(tester, 'stage:p1'), sentence, reason: '«$pasted»');
        await _send(tester);
        expect(sent.length, 0, reason: '«$pasted»');
        expect(find.text(sentence), findsOneWidget, reason: '«$pasted»: one sentence in view');
      }
      for (final String over in <String>['300000000', '100000001', '1111111111111']) {
        await _paste(tester, 'stage-amount-0', over);
        expect(_sentence(tester, 'stage:p1'), _s4, reason: '«$over»');
        await _send(tester);
        expect(sent.length, 0, reason: '«$over»');
        expect(find.text('اكتب سعرًا لكل مرحلة'), findsNothing, reason: 'the stage has no price to be unpriced about: the text is no number');
      }
    });

    testWidgets('A PERSIAN-DIGIT ROW TYPED KEY BY KEY into a milestone: «۴۵۰۰٫۵» is named; «۹۰۰۰۰» is «90,000» and the offer goes', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _withStage());
      await _type(tester, 'stage-amount-0', '۴۵۰۰٫۵');
      expect(_box(tester, 'stage-amount-0'), '4,500.5');
      expect(_sentence(tester, 'stage:p1'), _s1);
      await _send(tester);
      expect(sent.length, 0);
      await _type(tester, 'stage-amount-0', '۹۰۰۰۰');
      expect(_box(tester, 'stage-amount-0'), '90,000');
      await _send(tester);
      expect(sent.length, 1);
      expect(sent.single.stages.single.amount, 90000);
      await _sentAndClosed(tester);
    });
  });

  group('«حدد السعر»\'s total', () {
    testWidgets('EVERY ROW: named under the box, 0 sends; over range says «من 1» (a price of 0 is refused there); the Persian-digit row typed key by key',
        (WidgetTester tester) async {
      final ServiceApplication offer = _pricelessOffer();
      final List<QuoteSheetValues> sent = await _open(
        tester,
        initial: const QuoteSheetValues(startsOn: '2026-12-01', endsOn: '2026-12-31', lines: <QuotePriceLine>[]),
        mode: QuoteSheetMode.setPrice,
        offer: offer,
      );
      for (final (String pasted, String shown, String sentence) in _rows) {
        await _paste(tester, 'quote-total', '');
        await _paste(tester, 'quote-total', pasted);
        expect(_box(tester, 'quote-total'), shown, reason: '«$pasted»');
        expect(_sentence(tester, 'total'), sentence, reason: '«$pasted»');
        await _send(tester, label: kSetPriceSend);
        expect(sent.length, 0, reason: '«$pasted»');
        expect(find.text(sentence), findsOneWidget, reason: '«$pasted»: one sentence in view');
      }
      for (final String over in <String>['100000001', '1111111111111']) {
        await _paste(tester, 'quote-total', over);
        expect(_sentence(tester, 'total'), _s4, reason: '«$over»: where 0 is refused it says «من 1»');
        await _send(tester, label: kSetPriceSend);
        expect(sent.length, 0);
      }
      await _type(tester, 'quote-total', '۴۵۰۰٫۵');
      expect(_box(tester, 'quote-total'), '4,500.5');
      expect(_sentence(tester, 'total'), _s1);
      await _type(tester, 'quote-total', '۳۸۰۰۰');
      expect(_box(tester, 'quote-total'), '38,000');
      expect(_sentence(tester, 'total'), isNull);
      expect(sent.length, 0);
      await _send(tester, label: kSetPriceSend);
      expect(sent.length, 1, reason: 'CONTROL: a readable price sets');
      expect(sent.single.total, 38000);
      await _sentAndClosed(tester);
    });
  });

  group('THE GATE, and what it hides', () {
    testWidgets('O5 THE NAMED CHECK COMES FIRST: a named total beside a priced part says its own sentence, never «اكتب السعر الإجمالي، أو اختر سعر بالبنود»',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(lines: _twoParts(10000, 0)));
      await _send(tester);
      expect(find.text(_needTotal), findsOneWidget, reason: 'CONTROL: with a blank total the old sentence is said');
      expect(sent.length, 0);
      await _paste(tester, 'quote-total', '10.5');
      await _send(tester);
      expect(find.text(_needTotal), findsNothing);
      expect(find.text(_s1), findsOneWidget);
      expect(sent.length, 0);
    });

    testWidgets('O5 THE FIRST NAMED BOX SPEAKS IN THE FOOTER and the others keep their own copy: a named total and a named part', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(lines: _twoParts(10000, 0)));
      await _paste(tester, 'quote-total', '10.5');
      await _paste(tester, 'quote-line-amount-1', 'abc');
      await _send(tester);
      expect(sent.length, 0);
      expect(_sentence(tester, 'total'), isNull, reason: 'the footer says the total\'s sentence, so its own copy is hidden');
      expect(_sentence(tester, 'line:l2'), _s2, reason: 'another box is its own');
      expect(find.text(_s1), findsOneWidget);
    });

    testWidgets('V4 V5 A NAMED TOTAL HIDDEN BY «سعر بالبنود» is not on screen and refuses nothing: the offer goes for the parts\' sum, and the footer shows that sum, not «—»; back in «سعر إجمالي» it refuses again',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(lines: _twoParts(10000, 5000)));
      await _paste(tester, 'quote-total', '10.5');
      expect(_summary(tester), '—');
      await _pick(tester, 'سعر بالبنود');
      expect(_k('quote-total'), findsNothing, reason: 'the total is not drawn as a box in «سعر بالبنود»');
      expect(_summary(tester), '15,000 ريال', reason: 'the parts\' sum is what is sent: the hidden total does not touch the footer');
      expect(find.text(kQuoteSendOnceNote), findsOneWidget, reason: 'the priced note');
      await _send(tester);
      expect(sent.length, 1);
      expect(sent.single.mode, QuotePriceMode.parts);
      expect(sent.single.price, 15000);
      await _sentAndClosed(tester);
    });

    testWidgets('O25 _pickMode KEEPS A NAMED TOTAL: «سعر بالبنود» and back leaves «10.5» as typed, and a blank total still takes the parts\' sum (control)',
        (WidgetTester tester) async {
      await _open(tester, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(10000, 5000)));
      await _pick(tester, 'سعر إجمالي');
      expect(_box(tester, 'quote-total'), '15,000', reason: 'CONTROL: a blank total takes the parts\' sum, as before');
      await _paste(tester, 'quote-total', '10.5');
      await _pick(tester, 'سعر بالبنود');
      await _pick(tester, 'سعر إجمالي');
      expect(_box(tester, 'quote-total'), '10.5', reason: 'a named total is a typed one: never written over');
      expect(_sentence(tester, 'total'), _s1);
      await _paste(tester, 'quote-total', 'abc');
      await _pick(tester, 'سعر بالبنود');
      await _pick(tester, 'سعر إجمالي');
      expect(_box(tester, 'quote-total'), 'abc');
    });

    testWidgets('O25 _pickMode does not write a sum that leaves out a named part over a blank total', (WidgetTester tester) async {
      await _open(tester, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(10000, 0)));
      await _paste(tester, 'quote-line-amount-1', '10.5');
      await _pick(tester, 'سعر إجمالي');
      expect(_box(tester, 'quote-total'), '', reason: 'the sum of the parts that read (10,000) is not the price when a part could not be read');
    });

    testWidgets('O26 THE PARTS\' SUM LINES: the locked total says «—» and «مجموع البنود» is not drawn while a part is named; a readable part shows the sum (controls)',
        (WidgetTester tester) async {
      await _open(tester, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(10000, 5000)));
      expect(tester.widget<Text>(_k('quote-parts-total')).data, '15,000 ريال', reason: 'CONTROL');
      await _paste(tester, 'quote-line-amount-1', '10.5');
      expect(tester.widget<Text>(_k('quote-parts-total')).data, '—');
      await _pick(tester, 'سعر إجمالي');
      await _paste(tester, 'quote-total', '30000');
      expect(find.textContaining('مجموع البنود'), findsNothing, reason: 'the partial sum is not drawn beside a part the box could not read');
      await _paste(tester, 'quote-line-amount-1', '5000');
      expect(find.text('مجموع البنود 15,000 ريال'), findsOneWidget, reason: 'CONTROL: readable again, the sum is back');
    });

    testWidgets('O26 THE STAGES\' SUM LINE is not drawn while the price or a stage is named; the auto split is off then (O29)', (WidgetTester tester) async {
      await _open(tester, initial: _withStage(stage: 30000));
      expect(_k('quote-stages-sum'), findsOneWidget, reason: 'CONTROL');
      TextButton auto() => tester.widget<TextButton>(_k('setPriceAutoStages'));
      expect(auto().onPressed, isNotNull, reason: 'CONTROL: the split is on');
      await _paste(tester, 'stage-amount-0', '10.5');
      expect(_k('quote-stages-sum'), findsNothing, reason: 'a sum that leaves the named stage out is not shown');
      expect(auto().onPressed, isNull, reason: 'the split would write over the row it could not read');
      await _paste(tester, 'stage-amount-0', '30000');
      await _paste(tester, 'quote-total', '10.5');
      expect(_k('quote-stages-sum'), findsNothing, reason: 'the price is named');
      expect(_k('setPriceAutoStages'), findsNothing, reason: 'a named total has no price yet (0), and the split is drawn only over a price: nothing to write over the stages');
      await _paste(tester, 'quote-total', '90000');
      expect(_k('quote-stages-sum'), findsOneWidget);
      expect(auto().onPressed, isNotNull);
    });

    testWidgets('O26 THE BUDGET PILL is not drawn while the price is named (a partial sum or 0 is not the price)', (WidgetTester tester) async {
      await _open(tester, project: _project());
      await _paste(tester, 'quote-total', '30000');
      expect(_k('quote-budget-verdict'), findsOneWidget, reason: 'CONTROL: a readable price reads against the budget');
      await _paste(tester, 'quote-total', '30000.5');
      expect(_k('quote-budget-verdict'), findsNothing);
    });

    testWidgets('O26 THE BUDGET PILL is not drawn in «سعر بالبنود» while a part is named: a partial sum is not the price', (WidgetTester tester) async {
      await _open(tester, initial: _values(mode: QuotePriceMode.parts, lines: _twoParts(25000, 0)), project: _project());
      expect(_k('quote-budget-verdict'), findsOneWidget, reason: 'CONTROL: 25,000 is inside the budget');
      await _paste(tester, 'quote-line-amount-1', 'abc');
      expect(_k('quote-budget-verdict'), findsNothing);
      await _paste(tester, 'quote-line-amount-1', '');
      expect(_k('quote-budget-verdict'), findsOneWidget, reason: 'CONTROL: blank again, the pill is back');
    });

    testWidgets('O26 THE FOOTER: a named total is «—» and the send-once note stays the priced one; with a named part under a readable total the price still shows',
        (WidgetTester tester) async {
      await _open(tester, initial: _values(total: 20000, lines: _twoParts(10000, 0)));
      expect(_summary(tester), '20,000 ريال');
      expect(find.text(_pricedNote), findsOneWidget);
      await _paste(tester, 'quote-line-amount-1', '10.5');
      expect(_summary(tester), '20,000 ريال', reason: 'the price is the typed total, which reads');
      await _paste(tester, 'quote-total', '10.5');
      expect(_summary(tester), '—');
      expect(find.text(_pricedNote), findsOneWidget, reason: 'the note stays the priced one: the price is not «after the visit»');
      expect(find.text(_pricelessNote), findsNothing);
      await _paste(tester, 'quote-total', '');
      await _paste(tester, 'quote-line-amount-1', '');
      expect(_summary(tester), 'السعر بعد المعاينة', reason: 'CONTROL: a really blank total');
      expect(find.text(_pricelessNote), findsOneWidget);
    });

    testWidgets('A NAMED TOTAL leaves «حدد السعر والمدة أولًا» as it was (it is literally true: no number yet), and «أضف مرحلة» stays off', (WidgetTester tester) async {
      await _open(tester, initial: _values(startsOn: '2026-12-01', endsOn: '2026-12-31'));
      await _paste(tester, 'quote-total', '10.5');
      expect(find.text('حدد السعر والمدة أولًا لتقسيمهما على مراحل'), findsOneWidget);
      await _paste(tester, 'quote-total', '40000');
      expect(find.text('حدد السعر والمدة أولًا لتقسيمهما على مراحل'), findsNothing, reason: 'CONTROL: a price and a period allow milestones');
    });

    testWidgets('O30 THE «STUCK» LINE is not drawn beside a named sentence (the values it would be asked about are not what was typed); drawn for a readable offer (control)',
        (WidgetTester tester) async {
      await _open(tester, initial: _values(total: 20000), stuck: true);
      expect(_k('offerStuckLine'), findsOneWidget, reason: 'CONTROL');
      await _paste(tester, 'quote-total', '10.5');
      expect(_k('offerStuckLine'), findsNothing);
      expect(_sentence(tester, 'total'), _s1);
    });

    testWidgets('RV10 THE «STUCK» LINE reads only the drawn set: a named total that «سعر بالبنود» hides does not hide it (the parts\' sum is what is sent, and that is what was refused)',
        (WidgetTester tester) async {
      await _open(tester, initial: _values(lines: _twoParts(10000, 5000)), stuck: true);
      expect(_k('offerStuckLine'), findsOneWidget, reason: 'CONTROL: a readable offer that was refused already');
      await _paste(tester, 'quote-total', '10.5');
      expect(_k('offerStuckLine'), findsNothing, reason: 'the named total is ON the screen: its sentence is what the person must read');
      await _pick(tester, 'سعر بالبنود');
      expect(_k('quote-total'), findsNothing, reason: 'the total is hidden now');
      expect(_k('offerStuckLine'), findsOneWidget, reason: 'a total nobody can see holds nothing to read: the line is drawn as for a readable offer');
    });

    testWidgets('O29 THE «وزّع تلقائيًا» OF «حدد السعر» is off while a part is named, on with a readable part (control)', (WidgetTester tester) async {
      await _open(
        tester,
        initial: QuoteSheetValues(
          total: 30000,
          startsOn: '2026-12-01',
          endsOn: '2026-12-31',
          lines: _twoParts(0, 0),
        ),
        mode: QuoteSheetMode.setPrice,
        offer: _pricelessOffer(),
      );
      TextButton auto() => tester.widget<TextButton>(_k('setPriceAutoParts'));
      expect(auto().onPressed, isNotNull, reason: 'CONTROL');
      await _paste(tester, 'quote-line-amount-0', '10.5');
      expect(auto().onPressed, isNull);
      await _paste(tester, 'quote-line-amount-0', '10000');
      expect(auto().onPressed, isNotNull);
    });

    testWidgets('V5 A SHEET THAT SETS DATES ALONE draws no box of riyals, so a named text it holds in the total is not asked: the dates are sent (the gate asks the drawn set, never «every box»)',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(
        tester,
        initial: const QuoteSheetValues(
          startsOn: '2026-12-01',
          endsOn: '2026-12-31',
          lines: <QuotePriceLine>[],
          named: QuoteNamedTexts(total: '10.5'),
        ),
        mode: QuoteSheetMode.setPrice,
        offer: _pricedOfferNoDates(),
      );
      expect(_k('quote-total'), findsNothing, reason: 'the price stands: its box is not drawn');
      expect(find.text(_s1), findsNothing, reason: 'no sentence for a box that is not on the screen');
      await _send(tester, label: kSetDatesSend);
      expect(find.text(_s1), findsNothing);
      expect(sent.length, 1, reason: 'a refusal about a box nobody can see would leave the person with nothing to fix');
      await _sentAndClosed(tester);
    });

    testWidgets('V5 A SHEET THAT SETS DATES ALONE draws no row of parts either: a named part it holds is not asked', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(
        tester,
        initial: QuoteSheetValues(
          startsOn: '2026-12-01',
          endsOn: '2026-12-31',
          lines: _twoParts(0, 0),
          named: const QuoteNamedTexts(lines: <int, String>{1: 'abc'}),
        ),
        mode: QuoteSheetMode.setPrice,
        offer: _pricedOfferNoDates(),
      );
      expect(_k('quote-line-amount-1'), findsNothing, reason: 'the price stands: no row of parts is drawn');
      await _send(tester, label: kSetDatesSend);
      expect(find.text(_s2), findsNothing);
      expect(sent.length, 1);
      await _sentAndClosed(tester);
    });

    testWidgets('THE DRAWN SET IS THE SCREEN\'S (V5): the amount boxes in the tree are the boxes the gate asks, in each mode', (WidgetTester tester) async {
      await _open(tester, initial: _withStage(stage: 30000));
      Finder amounts() => find.byWidgetPredicate((Widget w) =>
          w is TextField && w.key is ValueKey<String> && RegExp(r'^(quote-total|quote-line-amount-\d+|stage-amount-\d+)$').hasMatch((w.key! as ValueKey<String>).value));
      expect(amounts(), findsNWidgets(2), reason: '«سعر إجمالي»: the total and the stage (no parts here)');
      expect(_k('quote-total'), findsOneWidget);
      expect(_k('stage-amount-0'), findsOneWidget);
      await _pick(tester, 'سعر بالبنود');
      expect(amounts(), findsNWidgets(1), reason: '«سعر بالبنود»: the total is not a box, the stage is');
      expect(_k('quote-total'), findsNothing);
      expect(_k('stage-amount-0'), findsOneWidget);
    });
  });

  group('H1 (the review of B1a, 4 Dec): a PASTE OVER A PRICE THE BOX ALREADY WROTE is kept as pasted and named, in the four boxes', () {
    /// What a person pastes over a price (select all, paste), and the price the box held when they did.
    const List<(String, String)> over = <(String, String)>[
      ('1,000', '4,5'),
      ('1,000', '10,50'),
      ('1,000', '3,8000'),
      ('1,000,000', '4,500,5'),
    ];

    final boxes = _boxCases;

    for (int b = 0; b < 4; b++) {
      testWidgets('typed into ${<String>['the total', 'a part', 'a stage price', '«حدد السعر»\'s total'][b]}, then pasted over: «4,5», «10,50», «3,8000» over «1,000» and «4,500,5» over «1,000,000» each end named, and onSend is called 0 times',
          (WidgetTester tester) async {
        final box = boxes[b];
        final List<QuoteSheetValues> sent = await box.open(tester, 0);
        for (final (String old, String pasted) in over) {
          await _paste(tester, box.key, '');
          await _paste(tester, box.key, old);
          expect(_box(tester, box.key), old, reason: 'CONTROL: «$old» is what the box wrote');
          expect(_sentence(tester, box.id), isNull, reason: 'CONTROL: a price is not named');
          await _paste(tester, box.key, pasted);
          expect(_box(tester, box.key), pasted, reason: '«$pasted» over «$old» is kept as pasted, never turned into another number');
          expect(_sentence(tester, box.id), _s1, reason: '«$pasted» over «$old»');
          await _send(tester, label: box.send);
          expect(sent.length, 0, reason: '«$pasted» over «$old»: not sent');
          expect(find.text(_s1), findsOneWidget, reason: '«$pasted» over «$old»: one sentence in view');
        }
        await _paste(tester, box.key, '');
        await _paste(tester, box.key, '1,000');
        await _paste(tester, box.key, '4500');
        expect(_box(tester, box.key), '4,500', reason: 'CONTROL: a paste that reads cleanly over a price is written canonical');
        expect(_sentence(tester, box.id), isNull);
      });

      testWidgets('a sheet that OPENS on a price in ${<String>['the total', 'a part', 'a stage price', '«حدد السعر»\'s total'][b]}: «4,5», «10,50» and «3,8000» pasted over it end named, 0 sends',
          (WidgetTester tester) async {
        final box = boxes[b];
        final num price = <num>[20000, 5000, 30000, 30000][b];
        final String shown = <String>['20,000', '5,000', '30,000', '30,000'][b];
        for (final String pasted in <String>['4,5', '10,50', '3,8000']) {
          await tester.pumpWidget(const SizedBox.shrink());
          final List<QuoteSheetValues> sent = await box.open(tester, price);
          expect(_box(tester, box.key), shown, reason: 'CONTROL: the sheet opens on the price');
          await _paste(tester, box.key, pasted);
          expect(_box(tester, box.key), pasted, reason: '«$pasted» over «$shown»');
          expect(_sentence(tester, box.id), _s1, reason: '«$pasted» over «$shown»');
          await _send(tester, label: box.send);
          expect(sent.length, 0, reason: '«$pasted» over «$shown»: not sent');
          expect(find.text(_s1), findsOneWidget);
        }
      });
    }

    testWidgets('the footer after a paste over a price says «—», never a number nobody wrote (the old box said «45 ريال» for «4,5» over «1,000»)', (WidgetTester tester) async {
      await _open(tester, initial: _values(total: 20000));
      expect(_summary(tester), '20,000 ريال');
      await _paste(tester, 'quote-total', '4,5');
      expect(_summary(tester), '—');
    });
  });

  group('H2 (the recheck of fix round 1, 5 Dec): a paste over a REAL SELECTION of a price is kept as pasted and named, in the four boxes: through Flutter\'s own select-all and toolbar paste, and through a selection the field holds', () {
    /// The clipboard answers [text] for the rest of the test (Flutter's toolbar paste reads it).
    void clipboard(WidgetTester tester, String text) {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
        if (call.method == 'Clipboard.getData') return <String, dynamic>{'text': text};
        if (call.method == 'Clipboard.hasStrings') return <String, dynamic>{'value': true};
        return null;
      });
    }

    EditableTextState editable(WidgetTester tester, String key) => tester.state<EditableTextState>(find.descendant(of: _k(key), matching: find.byType(EditableText)));
    TextEditingValue valueOf(WidgetTester tester, String key) => tester.widget<TextField>(_k(key)).controller!.value;

    /// The field focused (a tap), the controller's selection set to [from]..[to], then the keyboard hands over [text] as the new text: a key or a paste over that selection.
    Future<void> handOver(WidgetTester tester, String key, int from, int to, String text) async {
      await tester.ensureVisible(_k(key));
      await tester.tap(_k(key));
      await tester.pump();
      tester.widget<TextField>(_k(key)).controller!.selection = TextSelection(baseOffset: from, extentOffset: to);
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)));
      await tester.pump();
    }

    /// What the price was, how the box shows it, what is pasted over all of it, and what the box then holds (the digits of every script folded, nothing else touched).
    const List<(num, String, String, String)> rows = <(num, String, String, String)>[
      (4500, '4,500', '4,5', '4,5'),
      (4500, '4,500', '4,50', '4,50'),
      (4500, '4,500', '٤,٥', '4,5'),
      (1000, '1,000', '1,0000', '1,0000'),
    ];
    const List<String> names = <String>['the total', 'a part', 'a stage price', '«حدد السعر»\'s total'];

    for (int b = 0; b < 4; b++) {
      testWidgets('TOOLBAR: select all, then paste over the price in ${names[b]}: «4,5», «4,50», «٤,٥» over «4,500» and «1,0000» over «1,000» each end named (the box says what was pasted), and onSend is called 0 times',
          (WidgetTester tester) async {
        addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
        final box = _boxCases[b];
        for (final (num price, String shown, String pasted, String kept) in rows) {
          await tester.pumpWidget(const SizedBox.shrink());
          clipboard(tester, pasted);
          final List<QuoteSheetValues> sent = await box.open(tester, price);
          expect(_box(tester, box.key), shown, reason: 'CONTROL: the sheet opens on the price');
          await tester.ensureVisible(_k(box.key));
          await tester.tap(_k(box.key));
          await tester.pump();
          final EditableTextState state = editable(tester, box.key);
          state.selectAll(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(valueOf(tester, box.key).selection, TextSelection(baseOffset: 0, extentOffset: shown.length), reason: 'CONTROL: the whole price is REALLY selected, as the toolbar leaves it');
          await state.pasteText(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(_box(tester, box.key), kept, reason: '«$pasted» pasted over the selected «$shown»');
          expect(_sentence(tester, box.id), _s1, reason: '«$pasted» over the selected «$shown» is named under the box');
          await _send(tester, label: box.send);
          expect(sent.length, 0, reason: '«$pasted» over the selected «$shown»: not sent');
          expect(find.text(_s1), findsOneWidget, reason: '«$pasted» over the selected «$shown»: one sentence in view');
        }
      });

      testWidgets('CONTROLS the selection must not break, in ${names[b]}: «500» of «4,500» selected and «5» typed is «45»; «38000» pasted over the whole price is «38,000»; «50» selected and «7» typed is «4,700»',
          (WidgetTester tester) async {
        final box = _boxCases[b];
        await box.open(tester, 4500);
        await handOver(tester, box.key, 2, 5, '4,5');
        expect(_box(tester, box.key), '45', reason: 'a digits-only edit at one place, as the lead decided');
        expect(_sentence(tester, box.id), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
        await box.open(tester, 4500);
        await handOver(tester, box.key, 0, 5, '38000');
        expect(_box(tester, box.key), '38,000', reason: 'a paste that reads cleanly over a price is written canonical');
        expect(_sentence(tester, box.id), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
        await box.open(tester, 4500);
        await handOver(tester, box.key, 2, 4, '4,700');
        expect(_box(tester, box.key), '4,700');
        expect(_sentence(tester, box.id), isNull);
      });
    }

    testWidgets('an IME that RE-WRITES a composing «4,500» as «4,5» (the box holds the composing range): named, 0 sends; and digits typed while the keyboard composes them are written as before',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester);
      await tester.ensureVisible(_k('quote-total'));
      await tester.tap(_k('quote-total'));
      await tester.pump();
      tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 5), composing: TextRange(start: 0, end: 5)));
      await tester.pump();
      expect(_box(tester, 'quote-total'), '4,500');
      expect(tester.widget<TextField>(_k('quote-total')).controller!.value.composing, const TextRange(start: 0, end: 5), reason: 'CONTROL: the field really holds the composing range the keyboard sent');
      tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,5', selection: TextSelection.collapsed(offset: 3), composing: TextRange(start: 0, end: 3)));
      await tester.pump();
      expect(_box(tester, 'quote-total'), '4,5', reason: 'kept as the keyboard handed it, never turned into 45');
      expect(_sentence(tester, 'total'), _s1);
      await _send(tester);
      expect(sent.length, 0);
      await tester.pumpWidget(const SizedBox.shrink());
      await _open(tester);
      await tester.ensureVisible(_k('quote-total'));
      await tester.tap(_k('quote-total'));
      await tester.pump();
      for (final String text in <String>['4', '45', '450', '4500']) {
        tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length), composing: TextRange(start: 0, end: text.length)));
        await tester.pump();
      }
      expect(_box(tester, 'quote-total'), '4,500', reason: 'typing digits while they are composed is written as before');
      expect(_sentence(tester, 'total'), isNull);
    });

    testWidgets('NIT: the gate is cleared by the next edit: a total named over range, refused, then made readable and sent, whose refusal says the SAME sentence again, is not outlined (the old gate does not come back)',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, sendWith: (QuoteSheetValues _) async => throw StateError(_s3));
      BoxDecoration frame() => tester.widget<Container>(find.ancestor(of: _k('quote-total'), matching: find.byType(Container)).first).decoration! as BoxDecoration;
      await _paste(tester, 'quote-total', '100000001');
      await _send(tester);
      await tester.pumpAndSettle();
      expect(sent.length, 0);
      expect(frame().border, isNotNull, reason: 'CONTROL: the refused send outlines the box it named');
      await _paste(tester, 'quote-total', '5000');
      expect(frame().border, isNull);
      await _send(tester);
      await tester.pumpAndSettle();
      expect(sent.length, 1, reason: 'the offer reached onSend, which refused it with the sentence of row 3');
      expect(find.text(_s3), findsOneWidget, reason: 'the footer says what the send answered');
      expect(frame().border, isNull, reason: 'the total is readable now: a sentence that merely equals the old gate\'s is not its gate');
    });
  });

  group('LOW-2 (the review of B1a): after a refused send the held box is brought into view and outlined, and no copy changes', () {
    testWidgets('a long sheet: the first part holds «10.5», the person is at the bottom and presses send: the box is in the viewport, red-outlined, 0 sends, one sentence in view',
        (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(
        tester,
        initial: _values(
          mode: QuotePriceMode.parts,
          startsOn: '2026-12-01',
          endsOn: '2026-12-31',
          lines: <QuotePriceLine>[for (int i = 0; i < 6; i++) QuotePriceLine(label: 'بند ${i + 1}', amount: 1000)],
          stages: <ProposedStage>[for (int i = 1; i <= 3; i++) ProposedStage(id: 'p$i', title: 'مرحلة $i', amount: 2000, endsOn: '2026-12-1$i')],
        ),
      );
      await _paste(tester, 'quote-line-amount-0', '10.5');
      await tester.ensureVisible(_k('stage-amount-2'));
      await tester.pumpAndSettle();
      Rect port() => tester.getRect(find.byType(Scrollable).first);
      bool inView(String key) {
        final Rect r = tester.getRect(_k(key));
        return r.bottom > port().top && r.top < port().bottom;
      }

      expect(inView('quote-line-amount-0'), isFalse, reason: 'CONTROL: the person is at the bottom, the held box is out of view');
      expect(inView('stage-amount-2'), isTrue);
      await _send(tester);
      await tester.pumpAndSettle();
      expect(sent.length, 0);
      expect(find.text(_s1), findsOneWidget, reason: 'the footer says the sentence once; the box\'s own copy stays hidden (R48)');
      expect(_sentence(tester, 'line:l1'), isNull);
      expect(inView('quote-line-amount-0'), isTrue, reason: 'the held box is in the viewport after the refused send');
      BoxDecoration frame(String key) =>
          tester.widget<Container>(find.ancestor(of: _k(key), matching: find.byType(Container)).first).decoration! as BoxDecoration;
      expect(frame('quote-line-amount-0').border, isNotNull, reason: 'the held box is outlined');
      expect((frame('quote-line-amount-0').border! as Border).top.color, Colors.red.shade700);
      expect(frame('quote-line-amount-1').border, isNull, reason: 'no other box is');
      expect(frame('stage-amount-2').border, isNull);
      await _paste(tester, 'quote-line-amount-0', '1000');
      expect(frame('quote-line-amount-0').border, isNull, reason: 'the first edit clears the footer, and the outline goes with it');
    });

    testWidgets('the total of a first send is outlined too, and a readable box is never', (WidgetTester tester) async {
      await _open(tester);
      await _paste(tester, 'quote-total', '10.5');
      await _send(tester);
      await tester.pumpAndSettle();
      BoxDecoration frame() => tester.widget<Container>(find.ancestor(of: _k('quote-total'), matching: find.byType(Container)).first).decoration! as BoxDecoration;
      expect(frame().border, isNotNull);
      await _paste(tester, 'quote-total', '38000');
      expect(frame().border, isNull);
    });
  });

  group('CONTROLS the change must not move', () {
    testWidgets('THE SUM RULE and the question before a send whose parts do not add up to its total are unchanged', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _values(total: 50000, lines: _twoParts(10000, 20000)));
      await _send(tester);
      expect(find.text(kBreakdownMismatchTitle), findsOneWidget, reason: 'asked, not refused: the parts add up to 30,000');
      expect(sent.length, 0);
      await tester.tap(find.text(kBreakdownEdit));
      await tester.pump(const Duration(milliseconds: 400));
      expect(sent.length, 0);
      await _paste(tester, 'quote-line-amount-1', '40000');
      await _send(tester);
      expect(sent.length, 1, reason: 'the parts add up to the total: no question, the offer goes');
      expect(sent.single.total, 50000);
      await _sentAndClosed(tester);
    });

    testWidgets('milestones that do not add up to the price are refused with their sums, as before', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await _open(tester, initial: _withStage(stage: 80000));
      await _send(tester);
      expect(find.text('مجموع المراحل 80,000 ريال والسعر الإجمالي 90,000 ريال: يجب أن يتساويا'), findsOneWidget);
      expect(sent.length, 0);
    });
  });

  group('THE SENTENCE FITS the phone: nothing overflows, with a named total, a named part and a named stage at once', () {
    for (final (Size window, double ratio, double scale) in <(Size, double, double)>[
      (const Size(1080, 2400), 2.625, 1.0),
      (const Size(360 * 2, 640 * 2), 2.0, 1.3),
      (const Size(320 * 2, 640 * 2), 2.0, 1.0),
      (const Size(400 * 2, 800 * 2), 2.0, 1.3),
    ]) {
      testWidgets('${window.width / ratio} dp at text x$scale', (WidgetTester tester) async {
        final QuoteSheetValues start = QuoteSheetValues(
          message: _message,
          total: 90000,
          lines: _twoParts(10000, 0),
          startsOn: '2026-12-01',
          endsOn: '2026-12-31',
          stages: <ProposedStage>[ProposedStage(id: 'p1', title: 'الأساسات', amount: 0, endsOn: '2026-12-15')],
        );
        await _open(tester, initial: start, window: window, ratio: ratio, scale: scale);
        await _paste(tester, 'quote-total', '4,500.5');
        await _paste(tester, 'quote-line-amount-1', 'abc');
        await _paste(tester, 'stage-amount-0', '300000000');
        await _send(tester);
        expect(tester.takeException(), isNull, reason: 'no overflow stripes');
        final Size screen = tester.view.physicalSize / tester.view.devicePixelRatio;
        for (final String id in <String>['line:l2', 'stage:p1']) {
          final Finder f = _k('quote-amount-sentence-$id');
          await tester.ensureVisible(f);
          final Rect r = tester.getRect(f);
          expect(r.left, greaterThanOrEqualTo(0), reason: id);
          expect(r.right, lessThanOrEqualTo(screen.width), reason: id);
        }
      });
    }
  });
}
