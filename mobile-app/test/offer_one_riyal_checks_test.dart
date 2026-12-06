// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw A2 (B4 review F2, F3). The offer card says «within one riyal» three times, and says it in whole halalas (the owner, first-hand, 4 Dec 2026:
// money is never guessed, and amounts keep their halalas): the milestones against the price (the card's red «مجموع المراحل … ويختلف» line), the lines
// against the price that stands (the title «تفصيل السعر كما أُرسل»), and the lines against the price they were sent for (the card's red «مجموع البنود …
// ويختلف» line and «مسار عرضك»'s amber «مجموع البنود … لا يساوي السعر»). On doubles `(a - b).abs() <= 1` says «differs» for two amounts exactly one riyal
// apart: 1.18 and 2.18 are 1.0000000000000002 apart, and 4096.60 and 4095.60 are 1.0000000000004547. The tolerance itself (one riyal, inclusive) is a display
// decision this batch does not move.
//
// Every expectation is written out here by hand from the rule, never read back from the code under test; what the widget rows assert is what is DRAWN, found
// in the whole tree. Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are short).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/quote_widgets.dart';

import 'offer_edits_support.dart' as support;
import 'schedule_support.dart';

/// Noon in Riyadh, 21 November 2026.
final DateTime _now = DateTime.utc(2026, 11, 21, 9);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

Map<String, dynamic> _line(String label, num amount) => <String, dynamic>{'label': label, 'amount': amount};
Map<String, dynamic> _stage(String id, String title, num amount) =>
    <String, dynamic>{'id': id, 'title': title, 'amount': amount, 'durationDays': 0, 'note': '', 'endsOn': '2026-12-15'};

ServiceApplication _offer({
  num price = 150000,
  num? filedPrice,
  List<Map<String, dynamic>> lines = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[],
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorName': 'مقاول', 'status': 'pending', 'price': price, 'durationDays': 31,
      'message': 'رسالتي للعميل', 'date': _ago(const Duration(days: 2)), 'priceMode': 'total', 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
      'priceLines': lines, 'warranty': '', if (filedPrice != null) ...<String, dynamic>{'filedPrice': filedPrice, 'filedDurationDays': 31},
      'proposedStages': stages, 'rounds': const <Map<String, dynamic>>[],
    });

Future<void> _pumpIn(WidgetTester tester, Widget child) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(400 * 3, 3000 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: Center(child: SizedBox(width: 400, child: child)))),
      ),
    ),
  ));
  await tester.pump();
}

Future<void> _card(WidgetTester tester, ServiceApplication q) => _pumpIn(tester, QuoteLine(application: q, now: _now));
Future<void> _journey(WidgetTester tester, ServiceApplication q) =>
    _pumpIn(tester, QuoteJourney(application: q, project: support.offerTestRow(), myPhone: '', now: _now));

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late DateTime Function() wasNow;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    wasNow = terms.quoteNow;
    isGuestUser = false;
    terms.quoteNow = () => schedNow;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    terms.quoteNow = wasNow;
  });

  group('amountsWithinOneRiyal: one riyal apart still counts, in whole halalas', () {
    test('N0 exactly one riyal apart is within, whatever the size (1.18/2.18, 4096.60/4095.60, 3000.60/2999.60), in either order', () {
      expect(amountsWithinOneRiyal(1.18, 2.18), isTrue, reason: 'on doubles 2.18 - 1.18 is 1.0000000000000002');
      expect(amountsWithinOneRiyal(2.18, 1.18), isTrue);
      expect(amountsWithinOneRiyal(4096.60, 4095.60), isTrue, reason: 'on doubles the difference is 1.0000000000004547');
      expect(amountsWithinOneRiyal(4095.60, 4096.60), isTrue);
      expect(amountsWithinOneRiyal(3000.60, 2999.60), isTrue);
    });

    test('N0b a halala past the riyal is not within (1.01 apart), in either order; CONTROL: whole amounts 1000 vs 999 and 1001 are within, 1002 and 998 are not', () {
      expect(amountsWithinOneRiyal(3000.60, 2999.59), isFalse);
      expect(amountsWithinOneRiyal(2999.59, 3000.60), isFalse);
      expect(amountsWithinOneRiyal(1.18, 2.19), isFalse);
      expect(amountsWithinOneRiyal(1000, 1001), isTrue);
      expect(amountsWithinOneRiyal(1000, 999), isTrue);
      expect(amountsWithinOneRiyal(1000, 1002), isFalse);
      expect(amountsWithinOneRiyal(1000, 998), isFalse);
      expect(amountsWithinOneRiyal(1000, 1000), isTrue);
    });

    test('N0c the halalas are ROUNDED out of the double, never cut: 1.13 against 0.12 is 1.01 apart, 1.29 against 0.29 is exactly one riyal, in either order', () {
      expect(1.13 * 100, lessThan(113), reason: 'on doubles 1.13 is 112.99999999999999 halalas: cutting it reads 112, a riyal exactly from 0.12');
      expect(0.29 * 100, lessThan(29), reason: 'on doubles 0.29 is 28.999999999999996 halalas: cutting it reads 28, so 1.29 would be 1.01 from it');
      expect(amountsWithinOneRiyal(1.13, 0.12), isFalse, reason: '113 - 12 = 101 halalas');
      expect(amountsWithinOneRiyal(0.12, 1.13), isFalse);
      expect(amountsWithinOneRiyal(1.29, 0.29), isTrue, reason: '129 - 29 = 100 halalas');
      expect(amountsWithinOneRiyal(0.29, 1.29), isTrue);
      expect(amountsWithinOneRiyal(11.03, 10.03), isTrue, reason: '10.03 is 1002.9999999999999 halalas');
      expect(amountsWithinOneRiyal(1.57, 0.57), isTrue, reason: '0.57 is 56.99999999999999 halalas');
      expect(amountsWithinOneRiyal(2.01, 1.00), isFalse, reason: '201 - 100 = 101 halalas; 2.01 is 200.99999999999997, so cutting reads 200 and says exactly one riyal');
      expect(amountsWithinOneRiyal(1.12, 0.12), isTrue, reason: 'CONTROL: 1.12 is 112.00000000000001 and 0.12 is 12.0 halalas, so cutting and rounding read the same');
      expect(amountsWithinOneRiyal(1.12, 0.12), amountsWithinOneRiyal(0.12, 1.12), reason: 'CONTROL: the order never matters');
    });
  });

  group('THE MILESTONES against the price (stagedMatchesPrice)', () {
    test('N1 0.54 + 0.64 under 2.18 and 2048.20 + 2048.40 under 4095.60 are exactly one riyal apart: they match; 1.01 apart differs', () {
      expect(_offer(price: 2.18, stages: <Map<String, dynamic>>[_stage('k1', 'أ', 0.54), _stage('k2', 'ب', 0.64)]).stagedMatchesPrice, isTrue);
      expect(_offer(price: 4095.60, stages: <Map<String, dynamic>>[_stage('k1', 'أ', 2048.20), _stage('k2', 'ب', 2048.40)]).stagedMatchesPrice, isTrue);
      expect(_offer(price: 2.19, stages: <Map<String, dynamic>>[_stage('k1', 'أ', 0.54), _stage('k2', 'ب', 0.64)]).stagedMatchesPrice, isFalse);
      expect(_offer(price: 2999.59, stages: <Map<String, dynamic>>[_stage('k1', 'أ', 1000.20), _stage('k2', 'ب', 2000.40)]).stagedMatchesPrice, isFalse);
    });

    test('N1b CONTROL, whole amounts: 1000 under 1001 matches, 1000 under 1002 differs, and a staged offer with no price matches', () {
      expect(_offer(price: 1001, stages: <Map<String, dynamic>>[_stage('k1', 'أ', 600), _stage('k2', 'ب', 400)]).stagedMatchesPrice, isTrue);
      expect(_offer(price: 1002, stages: <Map<String, dynamic>>[_stage('k1', 'أ', 600), _stage('k2', 'ب', 400)]).stagedMatchesPrice, isFalse);
      expect(_offer(price: 0, stages: <Map<String, dynamic>>[_stage('k1', 'أ', 600)]).stagedMatchesPrice, isTrue);
    });

    testWidgets('N2 the card\'s red milestones line: milestones 0.54 + 0.64 under 2.18 draw NO «ويختلف عن المبلغ المعلن»; 1.01 apart draws it with the sum',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 2.18, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 0.54), _stage('k2', 'التشطيب', 0.64)]));
      expect(find.text('0.54 ريال'), findsOneWidget, reason: 'the milestones were drawn, so the absence below is not a card that drew nothing');
      expect(find.textContaining('ويختلف عن المبلغ المعلن'), findsNothing);
      await _card(tester, _offer(price: 2.19, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 0.54), _stage('k2', 'التشطيب', 0.64)]));
      expect(find.text('مجموع المراحل 1.18 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });

    testWidgets('N2b milestones 2048.20 + 2048.40 under 4095.60 draw no red line; 1000.20 + 2000.40 under 2999.59 (1.01 apart) draws «مجموع المراحل 3,000.60 ريال …»',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 4095.60, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 2048.20), _stage('k2', 'التشطيب', 2048.40)]));
      expect(find.text('2,048.20 ريال'), findsOneWidget);
      expect(find.textContaining('ويختلف عن المبلغ المعلن'), findsNothing);
      await _card(tester, _offer(price: 2999.59, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 1000.20), _stage('k2', 'التشطيب', 2000.40)]));
      expect(find.text('مجموع المراحل 3,000.60 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });

    testWidgets('N2c CONTROL, whole milestones 600 + 400: under 1001 no red line (one riyal apart), under 1002 «مجموع المراحل 1,000 ريال ويختلف عن المبلغ المعلن»',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 1001, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 600), _stage('k2', 'التشطيب', 400)]));
      expect(find.text('600 ريال'), findsOneWidget);
      expect(find.textContaining('ويختلف عن المبلغ المعلن'), findsNothing);
      await _card(tester, _offer(price: 1002, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 600), _stage('k2', 'التشطيب', 400)]));
      expect(find.text('مجموع المراحل 1,000 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });
  });

  group('THE LINES against the price they were sent for (breakdownMatchesPrice): the card\'s red line and «مسار عرضك»\'s amber one', () {
    test('N3 lines 0.54 + 0.64 under 2.18 and 2048.20 + 2048.40 under 4095.60 match; 1.01 apart differs; CONTROL: whole 1000 under 1001 matches, under 1002 differs', () {
      expect(_offer(price: 2.18, lines: <Map<String, dynamic>>[_line('أ', 0.54), _line('ب', 0.64)]).breakdownMatchesPrice, isTrue);
      expect(_offer(price: 4095.60, lines: <Map<String, dynamic>>[_line('أ', 2048.20), _line('ب', 2048.40)]).breakdownMatchesPrice, isTrue);
      expect(_offer(price: 2.19, lines: <Map<String, dynamic>>[_line('أ', 0.54), _line('ب', 0.64)]).breakdownMatchesPrice, isFalse);
      expect(_offer(price: 2999.59, lines: <Map<String, dynamic>>[_line('أ', 1000.20), _line('ب', 2000.40)]).breakdownMatchesPrice, isFalse);
      expect(_offer(price: 1001, lines: <Map<String, dynamic>>[_line('أ', 600), _line('ب', 400)]).breakdownMatchesPrice, isTrue);
      expect(_offer(price: 1002, lines: <Map<String, dynamic>>[_line('أ', 600), _line('ب', 400)]).breakdownMatchesPrice, isFalse);
    });

    testWidgets('N4 the card: lines 0.54 + 0.64 under 2.18 draw NO «ويختلف عن المبلغ المعلن»; 1.01 apart draws «مجموع البنود 1.18 ريال ويختلف عن المبلغ المعلن»',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 2.18, lines: <Map<String, dynamic>>[_line('المصنعية', 0.54), _line('المواد', 0.64)]));
      expect(find.text('0.54 ريال'), findsOneWidget, reason: 'the lines were drawn, so the absence below is not a card that drew nothing');
      expect(find.textContaining('ويختلف عن المبلغ المعلن'), findsNothing);
      await _card(tester, _offer(price: 2.19, lines: <Map<String, dynamic>>[_line('المصنعية', 0.54), _line('المواد', 0.64)]));
      expect(find.text('مجموع البنود 1.18 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });

    testWidgets('N4b the card: lines 2048.20 + 2048.40 under 4095.60 draw no red line; CONTROL: whole 600 + 400 under 1001 none, under 1002 «مجموع البنود 1,000 ريال …»',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 4095.60, lines: <Map<String, dynamic>>[_line('المصنعية', 2048.20), _line('المواد', 2048.40)]));
      expect(find.text('2,048.20 ريال'), findsOneWidget);
      expect(find.textContaining('ويختلف عن المبلغ المعلن'), findsNothing);
      await _card(tester, _offer(price: 1001, lines: <Map<String, dynamic>>[_line('المصنعية', 600), _line('المواد', 400)]));
      expect(find.text('600 ريال'), findsOneWidget);
      expect(find.textContaining('ويختلف عن المبلغ المعلن'), findsNothing);
      await _card(tester, _offer(price: 1002, lines: <Map<String, dynamic>>[_line('المصنعية', 600), _line('المواد', 400)]));
      expect(find.text('مجموع البنود 1,000 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });

    testWidgets('N5 «مسار عرضك»: lines 0.54 + 0.64 under 2.18 draw NO «لا يساوي السعر»; 1.01 apart draws «مجموع البنود 1.18 ريال لا يساوي السعر»; whole 600 + 400 under 1001 none, 1002 draws it',
        (WidgetTester tester) async {
      await _journey(tester, _offer(price: 2.18, lines: <Map<String, dynamic>>[_line('المصنعية', 0.54), _line('المواد', 0.64)]));
      expect(find.text('0.54 ريال'), findsOneWidget);
      expect(find.textContaining('لا يساوي السعر'), findsNothing);
      await _journey(tester, _offer(price: 2.19, lines: <Map<String, dynamic>>[_line('المصنعية', 0.54), _line('المواد', 0.64)]));
      expect(find.text('مجموع البنود 1.18 ريال لا يساوي السعر'), findsOneWidget);
      await _journey(tester, _offer(price: 1001, lines: <Map<String, dynamic>>[_line('المصنعية', 600), _line('المواد', 400)]));
      expect(find.text('600 ريال'), findsOneWidget);
      expect(find.textContaining('لا يساوي السعر'), findsNothing);
      await _journey(tester, _offer(price: 1002, lines: <Map<String, dynamic>>[_line('المصنعية', 600), _line('المواد', 400)]));
      expect(find.text('مجموع البنود 1,000 ريال لا يساوي السعر'), findsOneWidget);
    });
  });

  group('THE LINES against the price that stands (_linesMakeThePrice, through «تفصيل السعر كما أُرسل»)', () {
    testWidgets('N6 a price that moved to 2.18 over lines 0.54 + 0.64 (one riyal apart) is the lines\' own split: the title says «تفصيل السعر», not «كما أُرسل»; at 2.19 it says «كما أُرسل: 5 ريال»',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 2.18, filedPrice: 5, lines: <Map<String, dynamic>>[_line('المصنعية', 0.54), _line('المواد', 0.64)]));
      expect(find.text('تفصيل السعر'), findsOneWidget);
      expect(find.textContaining('كما أُرسل'), findsNothing);
      await _card(tester, _offer(price: 2.19, filedPrice: 5, lines: <Map<String, dynamic>>[_line('المصنعية', 0.54), _line('المواد', 0.64)]));
      expect(find.text('تفصيل السعر كما أُرسل: 5 ريال'), findsOneWidget);
      expect(find.text('تفصيل السعر'), findsNothing);
    });

    testWidgets('N6b lines 2048.20 + 2048.40 under a price that moved to 4095.60: «تفصيل السعر»; CONTROL: whole 600 + 400 under 1001 «تفصيل السعر», under 1002 «كما أُرسل: 2,000 ريال»',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 4095.60, filedPrice: 9000, lines: <Map<String, dynamic>>[_line('المصنعية', 2048.20), _line('المواد', 2048.40)]));
      expect(find.text('تفصيل السعر'), findsOneWidget);
      expect(find.textContaining('كما أُرسل'), findsNothing);
      await _card(tester, _offer(price: 1001, filedPrice: 2000, lines: <Map<String, dynamic>>[_line('المصنعية', 600), _line('المواد', 400)]));
      expect(find.text('تفصيل السعر'), findsOneWidget);
      expect(find.textContaining('كما أُرسل'), findsNothing);
      await _card(tester, _offer(price: 1002, filedPrice: 2000, lines: <Map<String, dynamic>>[_line('المصنعية', 600), _line('المواد', 400)]));
      expect(find.text('تفصيل السعر كما أُرسل: 2,000 ريال'), findsOneWidget);
    });

    test('N6c the model: moved-since-sent is false one riyal apart (2.18 over 0.54 + 0.64) and true 1.01 apart; the price the lines explain follows it', () {
      final ServiceApplication near = _offer(price: 2.18, filedPrice: 5, lines: <Map<String, dynamic>>[_line('أ', 0.54), _line('ب', 0.64)]);
      expect(near.priceMovedSinceSent, isFalse);
      expect(near.linesPrice, 2.18);
      final ServiceApplication far = _offer(price: 2.19, filedPrice: 5, lines: <Map<String, dynamic>>[_line('أ', 0.54), _line('ب', 0.64)]);
      expect(far.priceMovedSinceSent, isTrue);
      expect(far.linesPrice, 5);
    });
  });

  group('F3: the lines are added in whole halalas before the card compares them (1000.20 + 2000.40 is 3000.60, not 3000.6000000000004)', () {
    test('F3a the lines\' total is EXACTLY the 3000.60 an offer says, and the milestones\' is too (a plain sum of the doubles is 3000.6000000000004)', () {
      expect(1000.20 + 2000.40 == 3000.60, isFalse, reason: 'the double sum is off by a hair: this is why the sum is added in halalas');
      expect(_offer(lines: <Map<String, dynamic>>[_line('أ', 1000.20), _line('ب', 2000.40)]).breakdownTotal == 3000.60, isTrue);
      expect(_offer(stages: <Map<String, dynamic>>[_stage('k1', 'أ', 1000.20), _stage('k2', 'ب', 2000.40)]).stagedTotal == 3000.60, isTrue);
    });

    testWidgets('F3b the card: lines 1000.20 + 2000.40 under a price of 2,999.60 (exactly one riyal apart) draw no «ويختلف عن المبلغ المعلن» line; 1.01 apart (2,999.59) draws it',
        (WidgetTester tester) async {
      await _card(tester, _offer(price: 2999.60, lines: <Map<String, dynamic>>[_line('المصنعية', 1000.20), _line('المواد', 2000.40)]));
      expect(find.text('1,000.20 ريال'), findsOneWidget, reason: 'the lines were drawn, so the absence below is not a card that drew nothing');
      expect(find.text('2,000.40 ريال'), findsOneWidget);
      expect(find.textContaining('ويختلف عن المبلغ المعلن'), findsNothing);
      await _card(tester, _offer(price: 2999.59, lines: <Map<String, dynamic>>[_line('المصنعية', 1000.20), _line('المواد', 2000.40)]));
      expect(find.text('مجموع البنود 3,000.60 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });

    testWidgets('F3c «مسار عرضك» draws each line\'s SHARE of the halala-exact total: lines 2.97 + 10.23 (13.20) read «23%» and «78%»; on a plain double sum (13.200000000000001) they would read «22%» and «77%»',
        (WidgetTester tester) async {
      expect(2.97 + 10.23 == 13.20, isFalse, reason: 'the double sum is 13.200000000000001, a hair over: this is why the total is added in halalas');
      expect((2.97 * 100 / 13.20).round(), 23, reason: '22.5 shares round half up');
      expect((2.97 * 100 / (2.97 + 10.23)).round(), 22, reason: 'divided by the double sum it is 22.4999…, which rounds down');
      await _journey(tester, _offer(price: 13.20, lines: <Map<String, dynamic>>[_line('المصنعية', 2.97), _line('المواد', 10.23)]));
      expect(find.text('2.97 ريال'), findsOneWidget, reason: 'the lines were drawn, so the shares below are read off a journey that drew them');
      expect(find.text('10.23 ريال'), findsOneWidget);
      expect(find.text('23%'), findsOneWidget);
      expect(find.text('78%'), findsOneWidget);
      expect(find.text('22%'), findsNothing);
      expect(find.text('77%'), findsNothing);
      expect(find.textContaining('لا يساوي السعر'), findsNothing, reason: 'the lines make the price (13.20)');
      await _journey(tester, _offer(price: 1000, lines: <Map<String, dynamic>>[_line('المصنعية', 600), _line('المواد', 400)]));
      expect(find.text('60%'), findsOneWidget, reason: 'CONTROL: whole lines');
      expect(find.text('40%'), findsOneWidget);
    });
  });
}
