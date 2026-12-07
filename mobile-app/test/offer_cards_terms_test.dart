// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every offer card from the offer sheet's terms (0501; the owner, 20-21 Nov 2026, «تقديم عرض سعر»; plan
// .git/mokawlon-2a/phone/PLAN-offer-form.md §4, §5, §6, batch A2): the period instead of the days, the contractor's own price
// lines, each milestone's end date and the warranty — on the customer's offer card and «عروضي»'s (QuoteLine), on the
// contractor's «العرض كما أرسلته» (QuoteJourney), in the price talk's first sentence (NegotiationThread) and on «عروضي»'s
// update line — and an offer filed before them drawn from its old fields. Every sentence is written out here, never read
// from the code, and read back from the rendered tree.
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/offer_updates.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';
import 'package:real_state/ui/widgets/quotes/quote_widgets.dart';

/// Noon in Riyadh, 21 November 2026: the cards say a day of 2026 without its year.
final DateTime _now = DateTime.utc(2026, 11, 21, 9);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

Map<String, dynamic> _r(String by, String kind, int hoursAgo, {num price = 0, int days = 0}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'durationDays': days, 'note': '', 'at': _ago(Duration(hours: hoursAgo))};

Map<String, dynamic> _line(String label, num amount) => <String, dynamic>{'label': label, 'amount': amount};

Map<String, dynamic> _stage(String id, String title, num amount, {String? endsOn, int days = 0}) =>
    <String, dynamic>{'id': id, 'title': title, 'amount': amount, 'durationDays': days, 'note': '', 'endsOn': endsOn};

/// The lines of a 150,000 offer: 60,000 + 70,000 + 20,000.
final List<Map<String, dynamic>> _lines150 = <Map<String, dynamic>>[
  _line('المصنعية', 60000),
  _line('المواد', 70000),
  _line('التصاريح', 20000),
];

/// An offer of [price] sent two days ago, from 1 to 31 December 2026 unless told otherwise ([startsOn] null: an offer filed
/// before the period, whose length is [days] alone).
ServiceApplication _offer({
  num price = 150000,
  String mode = 'total',
  String? startsOn = '2026-12-01',
  String? endsOn = '2026-12-31',
  int days = 31,
  List<Map<String, dynamic>> lines = const <Map<String, dynamic>>[],
  String warranty = '',
  num? filedPrice,
  List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  Map<String, dynamic> extra = const <String, dynamic>{},
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorName': 'مقاول', 'status': 'pending', 'price': price,
      'durationDays': days, 'message': 'رسالتي للعميل', 'date': _ago(const Duration(days: 2)),
      'priceMode': mode, 'startsOn': startsOn, 'endsOn': endsOn, 'priceLines': lines, 'warranty': warranty,
      // As the API mapper reads it (quotes_api.dart): the server keeps no days as sent, a talk never moves the period.
      if (filedPrice != null) ...<String, dynamic>{'filedPrice': filedPrice, 'filedDurationDays': days},
      'proposedStages': stages, 'rounds': rounds, if (rounds.isNotEmpty) 'negotiation': 'countered',
      ...extra,
    });

Future<void> _pumpIn(WidgetTester tester, Widget child, {double width = 360}) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: SingleChildScrollView(
            child: Center(child: SizedBox(width: width, child: child)),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

/// The customer's offer card ([priceEnd] set, as the project's offers draw it) or «عروضي»'s (none).
Future<void> _pumpLine(WidgetTester tester, ServiceApplication a, {Widget? priceEnd, double width = 360}) =>
    _pumpIn(tester, QuoteLine(application: a, now: _now, priceEnd: priceEnd), width: width);

AskedService _project() => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p1', 'customerPhone': '', 'date': _ago(const Duration(days: 3)), 'isOpen': true, 'status': 'open',
      'location': 'الرياض', 'services': <String>['سباك'], 'applicationsCount': 3,
    });

Future<void> _pumpJourney(WidgetTester tester, ServiceApplication q) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(400 * 3, 3000 * 3);
  addTearDown(tester.view.reset);
  await _pumpIn(tester, QuoteJourney(application: q, project: _project(), myPhone: '', now: _now), width: 400);
}

/// The text of the Text keyed [key], or of the first Text inside it; null when nothing carries the key.
String? _text(WidgetTester tester, String key) {
  final Finder f = find.byKey(ValueKey<String>(key));
  if (f.evaluate().isEmpty) return null;
  final Widget w = tester.widget(f);
  if (w is Text) return w.data;
  return tester.widget<Text>(find.descendant(of: f, matching: find.byType(Text)).first).data;
}

/// Every Text inside the widget keyed [key], in the order it is built.
List<String?> _texts(WidgetTester tester, String key) => tester
    .widgetList<Text>(find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.byType(Text)))
    .map((Text t) => t.data)
    .toList();

void main() {
  group('THE MODEL', () {
    test('THE LINES A CARD LISTS: the offer\'s own, in order, a zero one never; an older offer\'s four cost lines in the old '
        'form\'s words; none at all says so', () {
      final ServiceApplication own = _offer(
          lines: <Map<String, dynamic>>[_line('الحفر', 40000), _line('فارغ', 0), _line('الخرسانة', 110000)],
          extra: <String, dynamic>{'costLabour': 5000});
      expect(own.shownPriceLines.map((QuotePriceLine l) => '${l.label}:${l.amount}').toList(),
          <String>['الحفر:40000', 'الخرسانة:110000'],
          reason: 'the offer\'s own lines win over a cost line stored beside them');
      expect(own.breakdownTotal, 150000);

      final ServiceApplication old = _offer(startsOn: null, endsOn: null, extra: <String, dynamic>{
        'costLabour': 60000, 'costMaterials': 0, 'costEquipment': 30000, 'costOther': 10000,
      });
      expect(old.shownPriceLines.map((QuotePriceLine l) => '${l.label}:${l.amount}').toList(),
          <String>['المصنعية:60000', 'المعدات:30000', 'أخرى:10000']);
      expect(<Object>[old.breakdownTotal, old.hasBreakdown], <Object>[100000, true]);

      expect(<Object>[_offer().shownPriceLines.length, _offer().hasBreakdown], <Object>[0, false]);
    });

    test('THE PRICE THE LINES WERE SENT FOR: a talk that moved the price leaves the lines on the price as sent (plan §6); a '
        'total the lines do not make is said, a price the talk moved is not', () {
      // Nothing moved it: the lines against the price.
      final ServiceApplication still = _offer(lines: _lines150, filedPrice: 150000);
      expect(<Object>[still.priceMovedSinceSent, still.linesPrice, still.breakdownMatchesPrice], <Object>[false, 150000, true]);

      // «سعر بالبنود», then the contractor's own new price: the lines still make the price as sent.
      final ServiceApplication moved = _offer(
          price: 140000, mode: 'parts', lines: _lines150, filedPrice: 150000,
          rounds: <Map<String, dynamic>>[_r('contractor', 'counter', 3, price: 140000)]);
      expect(<Object>[moved.priceMovedSinceSent, moved.linesPrice, moved.breakdownMatchesPrice], <Object>[true, 150000, true]);

      // «سعر إجمالي» sent as it was with lines that do not make it («إرسال كما هو»): said.
      final ServiceApplication anyway = _offer(price: 160000, lines: _lines150, filedPrice: 160000);
      expect(<Object>[anyway.priceMovedSinceSent, anyway.breakdownMatchesPrice], <Object>[false, false]);

      // ... and a talk then moved the price to the lines' very sum: the lines are the split of the price that stands (offrw B2,
      // M-6), so they are not «as sent» and no sum is said against the new price.
      final ServiceApplication landed = _offer(price: 150000, lines: _lines150, filedPrice: 160000);
      expect(<Object>[landed.priceMovedSinceSent, landed.linesPrice, landed.breakdownMatchesPrice], <Object>[false, 150000, true]);

      // A server that says nothing of the price as sent: the price that stands.
      final ServiceApplication unsaid = _offer(price: 140000, lines: _lines150);
      expect(<Object>[unsaid.priceMovedSinceSent, unsaid.linesPrice, unsaid.breakdownMatchesPrice], <Object>[false, 140000, false]);

      // No price yet (after the visit): nothing for the lines to differ from.
      expect(_offer(price: 0, lines: _lines150).breakdownMatchesPrice, isTrue);
    });
  });

  // APP-LINES-LABEL (offrw B2, §13.1 item 9, M-6, DECISIONS A.15): a round re-splits the parts to the new price, so the lines'
  // header and its amber sum read the CURRENT split — «كما أُرسل» only where the lines still explain the price as sent, the amber
  // only where they explain neither price.
  group('APP-LINES-LABEL: the lines against the price they explain', () {
    // 140,000 = 56,000 + 65,333 + 18,667: the 150,000 lines re-split to a price the contractor moved to.
    final List<Map<String, dynamic>> resplit = <Map<String, dynamic>>[
      _line('المصنعية', 56000), _line('المواد', 65333), _line('التصاريح', 18667),
    ];
    final List<Map<String, dynamic>> moved = <Map<String, dynamic>>[_r('contractor', 'counter', 3, price: 140000)];
    ServiceApplication resplitOffer() => _offer(price: 140000, mode: 'parts', lines: resplit, filedPrice: 150000, rounds: moved);
    ServiceApplication asSentOffer() => _offer(price: 140000, mode: 'parts', lines: _lines150, filedPrice: 150000, rounds: moved);
    ServiceApplication neitherOffer() => _offer(price: 140000, lines: _lines150, filedPrice: 160000, rounds: moved);

    test('THE THREE CASES: lines that sum to the price that stands are the current split; lines that sum to the price as sent are '
        '«as sent»; lines that sum to neither differ from the price they were sent for', () {
      final ServiceApplication re = resplitOffer();
      expect(<Object>[re.breakdownTotal, re.priceMovedSinceSent, re.linesPrice, re.breakdownMatchesPrice], <Object>[140000, false, 140000, true]);
      final ServiceApplication sent = asSentOffer();
      expect(<Object>[sent.breakdownTotal, sent.priceMovedSinceSent, sent.linesPrice, sent.breakdownMatchesPrice], <Object>[150000, true, 150000, true]);
      final ServiceApplication neither = neitherOffer();
      expect(<Object>[neither.breakdownTotal, neither.priceMovedSinceSent, neither.linesPrice, neither.breakdownMatchesPrice],
          <Object>[150000, true, 160000, false]);
      // A riyal of rounding is not a difference, in either arm.
      expect(_offer(price: 140001, mode: 'parts', lines: resplit, filedPrice: 150000).priceMovedSinceSent, isFalse);
    });

    testWidgets('THE OFFER CARD: re-split lines are titled «تفصيل السعر» with no sum said; lines still on the price as sent say so, '
        'with no sum said; lines on neither say «كما أُرسل» and the amber sum', (WidgetTester tester) async {
      await _pumpLine(tester, resplitOffer(), priceEnd: const SizedBox.shrink());
      expect(_text(tester, 'offerPriceLinesTitle'), 'تفصيل السعر');
      expect(_texts(tester, 'offerPriceLines'), contains('56,000 ريال'), reason: 'CONTROL: the re-split lines are the ones drawn');
      expect(find.textContaining('كما أُرسل'), findsNothing);
      expect(find.textContaining('مجموع البنود'), findsNothing, reason: 'no false amber against the new price');

      await _pumpLine(tester, asSentOffer(), priceEnd: const SizedBox.shrink());
      expect(_text(tester, 'offerPriceLinesTitle'), 'تفصيل السعر كما أُرسل: 150,000 ريال');
      expect(find.textContaining('مجموع البنود'), findsNothing);

      await _pumpLine(tester, neitherOffer(), priceEnd: const SizedBox.shrink());
      expect(_text(tester, 'offerPriceLinesTitle'), 'تفصيل السعر كما أُرسل: 160,000 ريال');
      expect(_texts(tester, 'offerPriceLines').last, 'مجموع البنود 150,000 ريال ويختلف عن المبلغ المعلن');
    });

    testWidgets('THE CONTRACTOR\'S PAGE says the same: the amber «لا يساوي السعر» only where the lines make neither price',
        (WidgetTester tester) async {
      await _pumpJourney(tester, resplitOffer());
      expect(find.byKey(const ValueKey<String>('quoteBreakdown')), findsOneWidget, reason: 'CONTROL: the breakdown is drawn');
      expect(find.textContaining('لا يساوي السعر'), findsNothing);
      await _pumpJourney(tester, asSentOffer());
      expect(find.byKey(const ValueKey<String>('quoteBreakdown')), findsOneWidget);
      expect(find.textContaining('لا يساوي السعر'), findsNothing);
      await _pumpJourney(tester, neitherOffer());
      expect(find.text('مجموع البنود 150,000 ريال لا يساوي السعر'), findsOneWidget);
    });
  });

  group('THE OFFER CARD (the customer\'s and «عروضي»\'s)', () {
    testWidgets('WHEN THE WORK RUNS: a dated offer says its period and its days, counted from the dates, the year only where it is '
        'not this one; an older offer its days; an offer with neither, nothing', (WidgetTester tester) async {
      await _pumpLine(tester, _offer());
      expect(_text(tester, 'offerPeriod'), 'من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا');
      expect(find.textContaining('مدة التنفيذ'), findsNothing);

      // The count is the dates', whatever days were stored beside them.
      await _pumpLine(tester, _offer(startsOn: '2026-12-20', endsOn: '2027-01-10', days: 30));
      expect(_text(tester, 'offerPeriod'), 'من 20 ديسمبر إلى 10 يناير 2027 · 22 يومًا');
      await _pumpLine(tester, _offer(startsOn: '2027-01-05', endsOn: '2027-01-30', days: 26));
      expect(_text(tester, 'offerPeriod'), 'من 5 يناير 2027 إلى 30 يناير 2027 · 26 يومًا');

      await _pumpLine(tester, _offer(startsOn: null, endsOn: null, days: 45));
      expect(_text(tester, 'offerPeriod'), 'مدة التنفيذ 45 يومًا');
      await _pumpLine(tester, _offer(startsOn: null, endsOn: null, days: 0));
      expect(find.byKey(const ValueKey<String>('offerPeriod')), findsNothing);
      expect(find.textContaining('مدة التنفيذ'), findsNothing);
    });

    testWidgets('BOTH CARDS say it: the customer\'s, with the price in its strip and «قبول» at its end, as «عروضي»\'s does',
        (WidgetTester tester) async {
      await _pumpLine(tester, _offer(lines: _lines150, warranty: 'سنة على السباكة'), priceEnd: const Text('قبول'));
      expect(find.byKey(const ValueKey<String>('offerPriceStrip')), findsOneWidget, reason: 'CONTROL: the customer\'s card');
      expect(<String?>[
        _text(tester, 'offerPeriod'),
        _text(tester, 'offerPriceLinesTitle'),
        _text(tester, 'offerWarranty'),
      ], <String>['من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا', 'تفصيل السعر', 'الضمان: سنة على السباكة']);
    });

    testWidgets('«تفصيل السعر»: the contractor\'s own lines, name and amount, in their order; «سعر بالبنود» only where the price is '
        'their sum; a total the lines do not make is said under them', (WidgetTester tester) async {
      await _pumpLine(tester, _offer(mode: 'parts', lines: _lines150, filedPrice: 150000));
      expect(_texts(tester, 'offerPriceLines'), <String>[
        'تفصيل السعر', 'سعر بالبنود',
        'المصنعية', '60,000 ريال', 'المواد', '70,000 ريال', 'التصاريح', '20,000 ريال',
      ]);

      await _pumpLine(tester, _offer(price: 160000, lines: _lines150, filedPrice: 160000));
      expect(find.byKey(const ValueKey<String>('offerPriceMode')), findsNothing, reason: '«سعر إجمالي» is not tagged');
      expect(_texts(tester, 'offerPriceLines').last, 'مجموع البنود 150,000 ريال ويختلف عن المبلغ المعلن');

      await _pumpLine(tester, _offer(lines: _lines150, filedPrice: 150000));
      expect(find.textContaining('مجموع البنود'), findsNothing, reason: 'lines that make the total say nothing more');
      await _pumpLine(tester, _offer());
      expect(find.byKey(const ValueKey<String>('offerPriceLines')), findsNothing, reason: 'no lines, no box');
    });

    testWidgets('A PRICE THE TALK MOVED: the lines are titled with the price they were sent for, beside the price that stands, and '
        'no sum is said against the new one (plan §6, case 16)', (WidgetTester tester) async {
      await _pumpLine(
          tester,
          _offer(price: 140000, mode: 'parts', lines: _lines150, filedPrice: 150000,
              rounds: <Map<String, dynamic>>[_r('contractor', 'counter', 3, price: 140000)]),
          priceEnd: const SizedBox.shrink());
      expect(_text(tester, 'offerPriceLinesTitle'), 'تفصيل السعر كما أُرسل: 150,000 ريال');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('offerPriceStrip')), matching: find.text('140,000 ريال')),
          findsOneWidget, reason: 'the price that stands, in the strip');
      expect(find.textContaining('مجموع البنود'), findsNothing);
    });

    testWidgets('AN OLDER OFFER: its four cost lines drawn as lines in the old words, a zero one left out, its milestones\' days, '
        'no materials however it was stored', (WidgetTester tester) async {
      await _pumpLine(
          tester,
          _offer(startsOn: null, endsOn: null, days: 21, price: 100000, extra: <String, dynamic>{
            'materials': 'included', 'costLabour': 60000, 'costEquipment': 40000,
          }, stages: <Map<String, dynamic>>[
            _stage('s1', 'المرحلة الأولى', 30000, days: 7),
            _stage('s2', 'المرحلة الثانية', 70000, days: 14),
          ]));
      expect(_texts(tester, 'offerPriceLines'),
          <String>['تفصيل السعر', 'المصنعية', '60,000 ريال', 'المعدات', '40,000 ريال']);
      expect(<String?>[_text(tester, 'offerStageEnd0'), _text(tester, 'offerStageEnd1')], <String>['7 أيام', '14 يومًا']);
      expect(<Finder>[find.text('شامل المواد'), find.text(QuoteMaterials.included.label)].map((Finder f) => f.evaluate().length),
          <int>[0, 0]);
    });

    testWidgets('«المراحل»: each milestone\'s name and amount, then «حتى» its end (the year where it is not this one); the count '
        'said in Arabic', (WidgetTester tester) async {
      await _pumpLine(
          tester,
          _offer(startsOn: '2026-12-01', endsOn: '2027-01-10', stages: <Map<String, dynamic>>[
            _stage('s1', 'الحفر والقواعد', 50000, endsOn: '2026-12-15'),
            _stage('s2', 'الهيكل', 100000, endsOn: '2027-01-10'),
          ]));
      expect(_texts(tester, 'offerStages'), <String>[
        'عرض على مرحلتين',
        'الحفر والقواعد', '50,000 ريال', 'حتى 15 ديسمبر',
        'الهيكل', '100,000 ريال', 'حتى 10 يناير 2027',
      ]);

      Map<String, dynamic> one(int i) => _stage('s$i', 'مرحلة $i', 1000, endsOn: '2026-12-${(i + 1).toString().padLeft(2, '0')}');
      final Map<int, String> titles = <int, String>{1: 'عرض على مرحلة واحدة', 3: 'عرض على 3 مراحل', 11: 'عرض على 11 مرحلة'};
      for (final MapEntry<int, String> e in titles.entries) {
        await _pumpLine(tester, _offer(price: 1000.0 * e.key, stages: <Map<String, dynamic>>[for (int i = 0; i < e.key; i++) one(i)]));
        expect(_text(tester, 'offerStagesTitle'), e.value);
      }
    });

    testWidgets('«الضمان»: in the contractor\'s words on the card; no line where there is none', (WidgetTester tester) async {
      await _pumpLine(tester, _offer(warranty: 'سنتان على العزل، وسنة على السباكة'));
      expect(_text(tester, 'offerWarranty'), 'الضمان: سنتان على العزل، وسنة على السباكة');
      await _pumpLine(tester, _offer());
      expect(find.byKey(const ValueKey<String>('offerWarranty')), findsNothing);
      expect(find.textContaining('الضمان'), findsNothing);
    });

    testWidgets('FIT: at twice the text on a 304-wide card, a period over two years, twenty long lines, twelve long milestones and '
        'the longest warranty stay inside the card', (WidgetTester tester) async {
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
      tester.view.physicalSize = const Size(1080, 2340);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final ServiceApplication a = _offer(
        price: 99999999, mode: 'parts', startsOn: '2027-12-20', endsOn: '2028-01-30', filedPrice: 99999999,
        lines: <Map<String, dynamic>>[for (int i = 0; i < 20; i++) _line('بند ${'طويل ' * 11}$i', i < 19 ? 4999999 : 4999980)],
        stages: <Map<String, dynamic>>[
          for (int i = 0; i < 12; i++)
            _stage('s$i', 'مرحلة ${'طويلة ' * 18}$i', i < 11 ? 8333333 : 8333336, endsOn: '2028-01-${(i + 1).toString().padLeft(2, '0')}'),
        ],
        warranty: 'ض' * 120,
      );
      await _pumpLine(tester, a, priceEnd: ElevatedButton(onPressed: () {}, child: const Text('قبول')), width: 304);
      expect(tester.takeException(), isNull);
      final Rect box = tester.getRect(find.byType(QuoteLine));
      for (final RenderParagraph p in tester.renderObjectList<RenderParagraph>(find.byType(RichText))) {
        final Rect r = MatrixUtils.transformRect(p.getTransformTo(null), Offset.zero & p.size);
        final String what = p.text.toPlainText();
        expect(<bool>[r.left >= box.left - 0.5, r.right <= box.right + 0.5], <bool>[true, true],
            reason: '«${what.length > 16 ? what.substring(0, 16) : what}» inside the card');
      }
      expect(_text(tester, 'offerPeriod'), 'من 20 ديسمبر 2027 إلى 30 يناير 2028 · 42 يومًا', reason: 'CONTROL: the period is drawn');
    });
  });

  group('«تفاصيل عرضك» (the contractor\'s own page; «العرض كما أرسلته» went on 7 Dec 2026: the price as sent is the path\'s first step)', () {
    /// A «سعر بالبنود» offer sent at 150,000 over December, its price moved to 140,000 by the contractor since, its milestones
    /// re-split to the new price, stored «شامل المواد» before the sheet stopped asking.
    ServiceApplication moved() => _offer(
          price: 140000, mode: 'parts', filedPrice: 150000, warranty: 'سنتان على العزل',
          lines: <Map<String, dynamic>>[_line('المصنعية', 60000), _line('الخرسانة', 90000)],
          extra: <String, dynamic>{'materials': 'included'},
          rounds: <Map<String, dynamic>>[_r('contractor', 'counter', 3, price: 140000)],
          stages: <Map<String, dynamic>>[
            _stage('s1', 'الحفر والقواعد', 40000, endsOn: '2026-12-15'),
            _stage('s2', 'الهيكل', 100000, endsOn: '2026-12-31'),
          ],
        );

    testWidgets('AS IT STANDS: the price the talk moved it to («سعرك الجديد»), how it is priced, the period with its days, the warranty, '
        'the lines with their shares; no materials; the price it was SENT at is the path\'s first step', (WidgetTester tester) async {
      await _pumpJourney(tester, moved());
      expect(<List<String?>>[
        _texts(tester, 'quoteOfferPrice'),
        _texts(tester, 'quoteOfferMode'),
        _texts(tester, 'quoteSentPeriod'),
        _texts(tester, 'quoteSentWarranty'),
      ], <List<String>>[
        <String>['سعرك الجديد', '140,000 ريال'],
        <String>['طريقة التسعير', 'سعر بالبنود'],
        <String>['مدة التنفيذ', 'من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا'],
        <String>['الضمان', 'سنتان على العزل'],
      ]);
      expect(find.byKey(const ValueKey<String>('quoteJourneySent')), findsNothing);
      expect(find.textContaining('أرسلتَ عرضك بـ 150,000 ريال'), findsOneWidget, reason: 'the price as sent, once, in the path');
      expect(find.byKey(const ValueKey<String>('quoteOfferUpdated')), findsNothing,
          reason: 'its lines (150,000) were never re-split to 140,000: nothing says they were');
      final Finder sent = find.byKey(const ValueKey<String>('quoteJourneyDetails'));
      expect(_texts(tester, 'quoteBreakdown'),
          <String>['تفصيل السعر', 'المصنعية', '40%', '60,000 ريال', 'الخرسانة', '60%', '90,000 ريال']);
      expect(find.descendant(of: sent, matching: find.textContaining('المواد')), findsNothing,
          reason: 'no «المواد» row, and «شامل المواد» nowhere');
      expect(find.text('شامل المواد'), findsNothing);
    });

    testWidgets('«المراحل» in their own section, at the amounts that stand now, each «حتى» its end with its share of the price',
        (WidgetTester tester) async {
      await _pumpJourney(tester, moved());
      expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteJourneyDetails')), matching: find.text('الهيكل')),
          findsNothing);
      expect(<String?>[_text(tester, 'quoteStageTerms0'), _text(tester, 'quoteStageTerms1')],
          <String>['حتى 15 ديسمبر · 29% من السعر', 'حتى 31 ديسمبر · 71% من السعر']);
      expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteJourneyStages')), matching: find.text('100,000 ريال')),
          findsOneWidget);
    });

    testWidgets('AN OLDER OFFER: its days; no «طريقة التسعير» without lines; «سعر إجمالي» where it has them; no warranty '
        'row without one', (WidgetTester tester) async {
      await _pumpJourney(tester, _offer(startsOn: null, endsOn: null, days: 21, price: 36000, filedPrice: 36000));
      expect(<Object?>[
        _texts(tester, 'quoteSentPeriod'),
        find.byKey(const ValueKey<String>('quoteOfferMode')).evaluate().length,
        find.byKey(const ValueKey<String>('quoteSentWarranty')).evaluate().length,
      ], <Object>[<String>['المدة: 21 يومًا'], 0, 0], reason: 'an offer with a length and no dates says «المدة: N يومًا» (plan §6.8)');

      await _pumpJourney(tester, _offer(lines: _lines150, filedPrice: 150000));
      expect(_texts(tester, 'quoteOfferMode'), <String>['طريقة التسعير', 'سعر إجمالي']);
    });
  });

  group('THE PRICE TALK and «عروضي»\'s update line', () {
    Future<void> pumpTalk(WidgetTester tester, ServiceApplication q, {required bool customer}) =>
        _pumpIn(tester, NegotiationThread(application: q, viewerIsCustomer: customer, now: _now));

    testWidgets('THE FIRST SENTENCE says the period (plan §4), to the customer and, mirrored, to the contractor; a price nobody can '
        'say any more is left out, the period never', (WidgetTester tester) async {
      final List<Map<String, dynamic>> talk = <Map<String, dynamic>>[_r('contractor', 'counter', 3, price: 140000)];
      await pumpTalk(tester, _offer(price: 140000, filedPrice: 150000, rounds: talk), customer: true);
      expect(_text(tester, 'talkSentence0'), 'أرسل المقاول عرضه بـ 150,000 ريال · من 1 ديسمبر إلى 31 ديسمبر');
      await pumpTalk(tester, _offer(price: 140000, filedPrice: 150000, rounds: talk), customer: false);
      expect(_text(tester, 'talkSentence0'), 'أرسلتَ عرضك بـ 150,000 ريال · من 1 ديسمبر إلى 31 ديسمبر');
      await pumpTalk(tester, _offer(price: 140000, rounds: talk), customer: true);
      expect(_text(tester, 'talkSentence0'), 'أرسل المقاول عرضه · من 1 ديسمبر إلى 31 ديسمبر');
      await pumpTalk(tester, _offer(startsOn: '2027-01-05', endsOn: '2027-01-30', filedPrice: 150000,
          rounds: <Map<String, dynamic>>[_r('customer', 'counter', 3, price: 120000)]), customer: true);
      expect(_text(tester, 'talkSentence0'), 'أرسل المقاول عرضه بـ 150,000 ريال · من 5 يناير 2027 إلى 30 يناير 2027');
    });

    test('«عروضي»\'s update on a dated offer says the new price alone; an older round with days says «مدة جديدة» in counted '
        'words', () {
      final OfferUpdate price = offerUpdatesFor(_offer(rounds: <Map<String, dynamic>>[_r('customer', 'counter', 3, price: 140000)])).single;
      expect(<String>[price.title, price.detail], <String>['العميل اقترح سعرًا جديدًا', '140,000 ريال بدل 150,000 ريال']);
      final OfferUpdate days = offerUpdatesFor(
              _offer(startsOn: null, endsOn: null, days: 30, rounds: <Map<String, dynamic>>[_r('customer', 'counter', 3, days: 3)]))
          .single;
      expect(<String>[days.title, days.detail], <String>['العميل اقترح مدة جديدة', 'مدة التنفيذ 3 أيام']);
    });
  });
}
