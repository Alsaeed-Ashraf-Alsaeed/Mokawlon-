// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The price talk in words (the owner, 18 Nov 2026, first-hand: «now I see only simple words like you 1900000 and an icon
// for the contractor rejection; fill it with all the details with proper understandable details»): the price that stands,
// the offer's first price struck once it moved, where the talk stands, then every move oldest first as a sentence with its
// time and its message — on the customer's card and, in the same words, on the contractor's own page. Every sentence is
// written out here, never read from the code, and read back from the rendered tree.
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
import 'package:real_state/ui/widgets/quotes/offer_path.dart';

final DateTime _now = DateTime(2026, 11, 19, 12);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

Map<String, dynamic> _r(String by, String kind, int hoursAgo, {num price = 0, int days = 0, String note = ''}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'durationDays': days, 'note': note, 'at': _ago(Duration(hours: hoursAgo))};

/// A quote filed at 40,000 over 45 days two days ago, the price now [price], with [rounds]; [filed]: whether the server says
/// what the offer was filed at.
ServiceApplication _q(List<Map<String, dynamic>> rounds, {num price = 40000, int days = 45, bool filed = true}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'status': 'pending', 'price': price, 'durationDays': days, 'message': 'عرض',
      'date': _ago(const Duration(days: 2)), 'negotiation': 'countered', 'rounds': rounds,
      if (filed) ...<String, dynamic>{'filedPrice': 40000, 'filedDurationDays': 45},
    });

/// The whole talk: the customer proposes, the contractor refuses it, proposes their own, the customer agrees.
final List<Map<String, dynamic>> _whole = <Map<String, dynamic>>[
  _r('customer', 'counter', 5, price: 36000, note: 'ميزانيتي محدودة'),
  _r('contractor', 'declined', 4, note: 'لا يغطي التكلفة'),
  _r('contractor', 'counter', 3, price: 38000, days: 30, note: 'هذا أقل سعر'),
  _r('customer', 'accepted', 1, price: 38000),
];

Future<void> _pump(WidgetTester tester, ServiceApplication q, {required bool customer, Widget? answers, double width = 360}) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: SingleChildScrollView(
            child: Center(
              child: SizedBox(
                width: width,
                child: NegotiationThread(application: q, viewerIsCustomer: customer, answers: answers, now: _now),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

String? _text(WidgetTester tester, String key) {
  final Finder f = find.byKey(ValueKey<String>(key));
  if (f.evaluate().isEmpty) return null;
  final Widget w = tester.widget(f);
  if (w is Text) return w.data;
  return tester.widget<Text>(find.descendant(of: f, matching: find.byType(Text)).first).data;
}

/// Each move's sentence, time and message, in the order drawn top to bottom.
List<(String?, String?, String?)> _moves(WidgetTester tester) {
  final List<(String?, String?, String?)> out = <(String?, String?, String?)>[];
  double last = -1;
  for (int i = 0; find.byKey(ValueKey<String>('talkMove$i')).evaluate().isNotEmpty; i++) {
    final double top = tester.getTopLeft(find.byKey(ValueKey<String>('talkMove$i'))).dy;
    expect(top, greaterThan(last), reason: 'move $i is drawn under move ${i - 1}');
    last = top;
    out.add((_text(tester, 'talkSentence$i'), _text(tester, 'talkTime$i'), _text(tester, 'talkMessage$i')));
  }
  return out;
}

void main() {
  // B-L-10 (the review): a counter filed before 0512 could carry only days. It proposes a LENGTH, not a price, and says so in the
  // words «عروضي» already uses («العميل اقترح مدة جديدة»); «اقترحتَ · 30 يومًا» read as a sentence with a word missing.
  test('A LEGACY DAYS-ONLY COUNTER reads «اقترح … مدة جديدة · N يومًا» to either side; a counter with a price reads as it did', () {
    final List<QuoteRound> rounds = <QuoteRound>[
      QuoteRound(by: RoundBy.customer, kind: RoundKind.counter, at: '2026-11-18T10:00:00.000Z', durationDays: 30),
      QuoteRound(by: RoundBy.contractor, kind: RoundKind.counter, at: '2026-11-18T11:00:00.000Z', durationDays: 21),
      QuoteRound(by: RoundBy.customer, kind: RoundKind.counter, at: '2026-11-18T12:00:00.000Z', price: 36000, durationDays: 30),
      QuoteRound(by: RoundBy.contractor, kind: RoundKind.counter, at: '2026-11-18T13:00:00.000Z', price: 38000),
    ];
    expect(talkRoundSentence(rounds, 0, viewerIsCustomer: false), 'اقترح العميل مدة جديدة · 30 يومًا');
    expect(talkRoundSentence(rounds, 0, viewerIsCustomer: true), 'اقترحتَ مدة جديدة · 30 يومًا');
    expect(talkRoundSentence(rounds, 1, viewerIsCustomer: true), 'اقترح المقاول مدة جديدة · 21 يومًا');
    expect(talkRoundSentence(rounds, 1, viewerIsCustomer: false), 'اقترحتَ مدة جديدة · 21 يومًا');
    expect(talkRoundSentence(rounds, 2, viewerIsCustomer: true), 'اقترحتَ 36,000 ريال · 30 يومًا', reason: 'a price and days: unchanged');
    expect(talkRoundSentence(rounds, 3, viewerIsCustomer: true), 'اقترح المقاول 38,000 ريال', reason: 'a price alone: unchanged');
  });

  testWidgets('THE CUSTOMER\'S CARD: the price that stands, the first one struck, «تم الاتفاق», then every move oldest first as '
      'a sentence with its time and its message — and no round counter', (WidgetTester tester) async {
    await _pump(tester, _q(_whole, price: 38000, days: 30), customer: true);
    expect(_text(tester, 'talkCurrent'), 'السعر الحالي: 38,000 ريال');
    expect(_text(tester, 'talkFirstPrice'), '40,000 ريال');
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkFirstPrice'))).style?.decoration, TextDecoration.lineThrough);
    expect(_text(tester, 'talkState'), 'تم الاتفاق على 38,000 ريال');
    expect(_moves(tester), <(String?, String?, String?)>[
      ('أرسل المقاول عرضه بـ 40,000 ريال · 45 يومًا', 'منذ يومين', null),
      ('اقترحتَ 36,000 ريال', 'منذ 5 ساعات', 'ميزانيتي محدودة'),
      ('رفض المقاول السعر المقترح 36,000 ريال', 'منذ 4 ساعات', 'لا يغطي التكلفة'),
      ('اقترح المقاول 38,000 ريال · 30 يومًا', 'منذ 3 ساعات', 'هذا أقل سعر'),
      ('وافقتَ على سعر المقاول 38,000 ريال', 'منذ ساعة', null),
    ]);
    expect(find.textContaining('من 8'), findsNothing);
    expect(find.textContaining('من 20'), findsNothing);
    expect(find.textContaining('التفاوض —'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('THE SAME TALK TO THE CONTRACTOR, in the mirror\'s words', (WidgetTester tester) async {
    await _pump(tester, _q(_whole, price: 38000, days: 30), customer: false);
    expect(_text(tester, 'talkState'), 'تم الاتفاق على 38,000 ريال');
    expect(_moves(tester).map(((String?, String?, String?) m) => m.$1).toList(), <String>[
      'أرسلتَ عرضك بـ 40,000 ريال · 45 يومًا',
      'اقترح العميل 36,000 ريال',
      'رفضتَ السعر المقترح 36,000 ريال',
      'اقترحتَ 38,000 ريال · 30 يومًا',
      'وافق العميل على سعرك 38,000 ريال',
    ]);
  });

  testWidgets('WHERE THE TALK STANDS, to each side: whose answer it waits on, an agreement on the customer\'s own price, twenty '
      'rounds spent, and nothing said after a refusal', (WidgetTester tester) async {
    Future<String?> state(List<Map<String, dynamic>> rounds, {required bool customer}) async {
      await _pump(tester, _q(rounds), customer: customer);
      return _text(tester, 'talkState');
    }

    final List<Map<String, dynamic>> theirs = <Map<String, dynamic>>[_r('contractor', 'counter', 2, price: 39000, note: 'بعد المعاينة')];
    final List<Map<String, dynamic>> mine = <Map<String, dynamic>>[_r('customer', 'counter', 2, price: 36000, note: 'ميزانيتي')];
    expect(<String?>[
      await state(theirs, customer: true),
      await state(mine, customer: true),
      await state(mine, customer: false),
      await state(theirs, customer: false),
    ], <String?>['بانتظار ردك', 'بانتظار رد المقاول', 'بانتظار ردك', 'بانتظار رد العميل']);

    await _pump(tester, _q(<Map<String, dynamic>>[...mine, _r('contractor', 'accepted', 1, price: 36000)], price: 36000), customer: true);
    expect(_text(tester, 'talkState'), 'تم الاتفاق على 36,000 ريال');
    expect(_moves(tester).last.$1, 'وافق المقاول على سعرك 36,000 ريال');

    expect(await state(<Map<String, dynamic>>[...mine, _r('contractor', 'declined', 1)], customer: true), isNull);

    final List<Map<String, dynamic>> twenty = <Map<String, dynamic>>[
      for (int i = 0; i < 20; i++)
        _r(i.isEven ? 'customer' : 'contractor', 'counter', 40 - i, price: 30000 + i * 100, note: 'جولة ${i + 1}'),
    ];
    expect(await state(twenty, customer: true), 'انتهت جولات التفاوض');
    expect(await state(twenty.sublist(0, 19), customer: true), 'بانتظار رد المقاول', reason: 'CONTROL: at nineteen it still waits');
  });

  testWidgets('THE FIRST PRICE is struck only where it is known and moved: a server that sends what the offer was filed at, or '
      'a talk that moved nothing; with neither, the offer\'s move names no price rather than a wrong one', (WidgetTester tester) async {
    final List<Map<String, dynamic>> mine = <Map<String, dynamic>>[_r('customer', 'counter', 2, price: 36000, note: 'ميزانيتي')];
    await _pump(tester, _q(mine, filed: false), customer: true);
    expect(_text(tester, 'talkFirstPrice'), isNull, reason: 'the price has not moved');
    expect(_moves(tester).first.$1, 'أرسل المقاول عرضه بـ 40,000 ريال · 45 يومًا', reason: 'nothing moved it: the price is the offer\'s');
    await _pump(tester, _q(_whole, price: 38000, days: 30, filed: false), customer: true);
    expect(_text(tester, 'talkCurrent'), 'السعر الحالي: 38,000 ريال');
    expect(_text(tester, 'talkFirstPrice'), isNull);
    expect(_moves(tester).first.$1, 'أرسل المقاول عرضه', reason: 'the price moved and the server did not say what it was');
  });

  // The owner, 23 Nov 2026: «The stepper looks bad in the user side make it like the contractor side» — where the answers sit in
  // the step that waits on them (QuoteJourney). They moved there from under the state line.
  testWidgets('THE ANSWERS sit in the step that waits on them, under its message, as on the contractor\'s path',
      (WidgetTester tester) async {
    await _pump(tester, _q(<Map<String, dynamic>>[_r('contractor', 'counter', 2, price: 39000, note: 'بعد المعاينة')]),
        customer: true, answers: const SizedBox(key: ValueKey<String>('answers'), height: 20));
    final double state = tester.getBottomLeft(find.byKey(const ValueKey<String>('talkState'))).dy;
    final double note = tester.getBottomLeft(find.byKey(const ValueKey<String>('talkNote1'))).dy;
    final double answers = tester.getTopLeft(find.byKey(const ValueKey<String>('answers'))).dy;
    expect(find.descendant(of: find.byKey(const ValueKey<String>('talkMove1')), matching: find.byKey(const ValueKey<String>('answers'))),
        findsOneWidget);
    expect(<bool>[state <= answers, note <= answers], <bool>[true, true]);
  });

  testWidgets('FIT: at twice the text on a 304-wide card, seven-figure prices, the struck one and long messages stay inside the '
      'talk', (WidgetTester tester) async {
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final ServiceApplication q = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'status': 'pending', 'price': 7250000, 'durationDays': 3650, 'message': 'عرض',
      'date': _ago(const Duration(days: 2)), 'filedPrice': 7300000, 'filedDurationDays': 3650, 'rounds': <Map<String, dynamic>>[
        _r('customer', 'counter', 5, price: 7100000, days: 3650, note: 'ن' * 280),
        _r('contractor', 'counter', 3, price: 7250000, days: 3650, note: 'https://example.com/${'a' * 100}'),
      ],
    });
    await _pump(tester, q, customer: true, width: 304);
    expect(tester.takeException(), isNull);
    final Rect box = tester.getRect(find.byType(NegotiationThread));
    for (final RenderParagraph p in tester.renderObjectList<RenderParagraph>(find.byType(RichText))) {
      // Through the paint transform: a mirrored icon (swap_horiz, send_outlined match the text direction under RTL) has its
      // origin on its far side, so origin & size points the wrong way (price talks, owner 18 Nov: the moves carry icons).
      final Rect r = MatrixUtils.transformRect(p.getTransformTo(null), Offset.zero & p.size);
      final String what = p.text.toPlainText();
      expect(<bool>[r.left >= box.left - 0.5, r.right <= box.right + 0.5], <bool>[true, true],
          reason: '«${what.length > 16 ? what.substring(0, 16) : what}» inside the talk');
    }
    expect(find.text('7,300,000 ريال'), findsOneWidget, reason: 'CONTROL: the struck price is drawn');
  });

  test('THE CONTRACTOR\'S PAGE says the talk in the same words: each round\'s step titled by its sentence, its message and time '
      'under it; the offer\'s own step at the price it was filed at', () {
    final AskedService project = AskedService.fromJson(<String, dynamic>{
      'apiId': 'p1', 'customerPhone': '', 'date': _ago(const Duration(days: 3)), 'isOpen': true, 'status': 'open',
      'services': <String>['سباك'], 'applicationsCount': 1,
    });
    final List<OfferPathItem> steps = offerPathItems(_q(_whole, price: 38000, days: 30),
        viewerIsCustomer: false, now: _now, others: project.applicationsCount, projectClosed: !project.isOpen);
    expect(steps.map((OfferPathItem s) => s.title).toList(), <String>[
      'أرسلتَ عرضك بـ 40,000 ريال · 45 يومًا',
      'اقترح العميل 36,000 ريال',
      'رفضتَ السعر المقترح 36,000 ريال',
      'اقترحتَ 38,000 ريال · 30 يومًا',
      'وافق العميل على سعرك 38,000 ريال',
      'قرار العميل',
    ]);
    // The time at the end of each step's title row, and each message in its own bubble (the customer's card draws the same).
    expect(steps.map((OfferPathItem s) => s.when).toList().sublist(0, 5), <String>[
      'منذ يومين',
      'منذ 5 ساعات',
      'منذ 4 ساعات',
      'منذ 3 ساعات',
      'منذ ساعة',
    ]);
    expect(steps.map((OfferPathItem s) => s.message).toList().sublist(0, 5), <String>[
      '',
      'ميزانيتي محدودة',
      'لا يغطي التكلفة',
      'هذا أقل سعر',
      '',
    ]);
  });
}
