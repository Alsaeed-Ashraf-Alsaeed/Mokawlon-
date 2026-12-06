// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B4, PRICE-LABEL-SWEEP, the rows that need the widget on screen (the pure functions, the source pin and the sums are
// offer_amounts_drawn_as_stored_test.dart's). The owner, first-hand, 4 Dec 2026 («1-a 2-yes 3-a 4-yes approved»): money is never guessed, and a stored
// amount keeps its halalas. Every offer surface the app draws from stored data says «1,000.50 ريال» for a stored 1000.50 and «1,000 ريال» for a whole 1000, and
// «1,001» is nowhere in view. What is asserted is what is DRAWN, found in the whole tree (`find.text`, `find.textContaining`), never what was called.
//
// Every expected sentence is written out here by hand from the rule, never read from the code under test.
//
// Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are short).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/quote_widgets.dart';
import 'package:real_state/ui/widgets/quotes/talk_header.dart';

import 'offer_edits_support.dart' as support;
import 'schedule_support.dart';

/// Noon in Riyadh, 21 November 2026.
final DateTime _now = DateTime.utc(2026, 11, 21, 9);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

Map<String, dynamic> _r(String by, String kind, {num price = 0}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'durationDays': 0, 'note': '', 'at': _ago(const Duration(hours: 3))};
Map<String, dynamic> _line(String label, num amount) => <String, dynamic>{'label': label, 'amount': amount};
Map<String, dynamic> _stage(String id, String title, num amount) =>
    <String, dynamic>{'id': id, 'title': title, 'amount': amount, 'durationDays': 0, 'note': '', 'endsOn': '2026-12-15'};

ServiceApplication _offer({
  num price = 150000,
  String mode = 'total',
  num? filedPrice,
  List<Map<String, dynamic>> lines = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorName': 'مقاول', 'status': 'pending', 'price': price, 'durationDays': 31,
      'message': 'رسالتي للعميل', 'date': _ago(const Duration(days: 2)), 'priceMode': mode, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
      'priceLines': lines, 'warranty': '', if (filedPrice != null) ...<String, dynamic>{'filedPrice': filedPrice, 'filedDurationDays': 31},
      'proposedStages': stages, 'rounds': rounds, if (rounds.isNotEmpty) 'negotiation': 'countered',
    });

Future<void> _pumpIn(WidgetTester tester, Widget child, {double width = 400}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(400 * 3, 3000 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: Center(child: SizedBox(width: width, child: child)))),
      ),
    ),
  ));
  await tester.pump();
}

Finder _in(String key, String text) => find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.text(text));

/// «1,001» (a stored 1000.50 rounded) is not on screen anywhere.
void _noRounding(String rounded) => expect(find.textContaining(rounded), findsNothing, reason: '$rounded is a stored amount rounded: never drawn');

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
    // A tap that lands on nothing is a failed test, not a warning.
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    terms.quoteNow = wasNow;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  // ---------------------------------------------------------------------------------------------------------------- the offer card

  group('THE OFFER CARD (QuoteLine): its price, its parts, its milestones and their sums say their halalas', () {
    testWidgets('Q1 the customer\'s card: the price strip says «1,000.50 ريال», and «1,001» is nowhere', (WidgetTester tester) async {
      await _pumpIn(tester, QuoteLine(application: _offer(price: 1000.50), now: _now, priceEnd: const SizedBox(width: 40, height: 20)));
      expect(_in('offerPriceStrip', '1,000.50 ريال'), findsOneWidget);
      _noRounding('1,001');
    });

    testWidgets('Q1b «عروضي»\'s card (no strip) says it too; CONTROL: a whole 1000 says «1,000 ريال» exactly as before', (WidgetTester tester) async {
      await _pumpIn(tester, QuoteLine(application: _offer(price: 1000.50), now: _now));
      expect(find.text('1,000.50 ريال'), findsOneWidget);
      _noRounding('1,001');
      await _pumpIn(tester, QuoteLine(application: _offer(price: 1000), now: _now));
      expect(find.text('1,000 ريال'), findsOneWidget);
      expect(find.textContaining('.'), findsNothing, reason: 'a whole price draws no decimal');
    });

    testWidgets('Q2 the parts: each says its halalas, and the sum under them (4500.40 + 4499.60) says «9,000 ريال» beside a total that differs',
        (WidgetTester tester) async {
      await _pumpIn(tester, QuoteLine(application: _offer(price: 20000, lines: <Map<String, dynamic>>[_line('المصنعية', 4500.40), _line('المواد', 4499.60)]), now: _now));
      expect(_in('offerPriceLines', '4,500.40 ريال'), findsOneWidget);
      expect(_in('offerPriceLines', '4,499.60 ريال'), findsOneWidget);
      expect(find.text('مجموع البنود 9,000 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
      _noRounding('4,500 ');
      _noRounding('4,501');
    });

    testWidgets('Q2b the parts 4500.25 + 0.50: the sum says «4,500.75 ريال», and the 0.50 says «0.50 ريال», never «1» or «0»', (WidgetTester tester) async {
      await _pumpIn(tester, QuoteLine(application: _offer(price: 20000, lines: <Map<String, dynamic>>[_line('المصنعية', 4500.25), _line('المواد', 0.50)]), now: _now));
      expect(_in('offerPriceLines', '4,500.25 ريال'), findsOneWidget);
      expect(_in('offerPriceLines', '0.50 ريال'), findsOneWidget);
      expect(find.text('مجموع البنود 4,500.75 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
      _noRounding('4,501');
    });

    testWidgets('Q2c CONTROL: whole parts 4500 + 4500 say «4,500 ريال» and «9,000 ريال» exactly as before', (WidgetTester tester) async {
      await _pumpIn(tester, QuoteLine(application: _offer(price: 20000, lines: <Map<String, dynamic>>[_line('المصنعية', 4500), _line('المواد', 4500)]), now: _now));
      expect(find.text('4,500 ريال'), findsNWidgets(2));
      expect(find.text('مجموع البنود 9,000 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });

    testWidgets('Q3 the milestones: each says its halalas, 0.40 says «0.40 ريال», and their sum (4500.40 + 4499.60) says «9,000 ريال»',
        (WidgetTester tester) async {
      await _pumpIn(
          tester,
          QuoteLine(
              application: _offer(price: 20000, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 4500.40), _stage('k2', 'التشطيب', 4499.60), _stage('k3', 'التسليم', 0.40)]),
              now: _now));
      expect(_in('offerStages', '4,500.40 ريال'), findsOneWidget);
      expect(_in('offerStages', '4,499.60 ريال'), findsOneWidget);
      expect(_in('offerStages', '0.40 ريال'), findsOneWidget);
      expect(find.text('مجموع المراحل 9,000.40 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
      _noRounding('4,501');
    });

    testWidgets('Q3b the milestones 4500.25 + 0.50 sum to «4,500.75 ريال»; CONTROL: 20000 + 20000 say «20,000 ريال» and «40,000 ريال»', (WidgetTester tester) async {
      await _pumpIn(tester, QuoteLine(application: _offer(price: 20000, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 4500.25), _stage('k2', 'التشطيب', 0.50)]), now: _now));
      expect(find.text('مجموع المراحل 4,500.75 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
      await _pumpIn(tester, QuoteLine(application: _offer(price: 30000, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 20000), _stage('k2', 'التشطيب', 20000)]), now: _now));
      expect(find.text('20,000 ريال'), findsNWidgets(2));
      expect(find.text('مجموع المراحل 40,000 ريال ويختلف عن المبلغ المعلن'), findsOneWidget);
    });

    testWidgets('Q4 «تفصيل السعر كما أُرسل»: the price the parts were SENT for keeps its halalas (2,000.50)', (WidgetTester tester) async {
      await _pumpIn(tester, QuoteLine(application: _offer(price: 1000.50, filedPrice: 2000.50, lines: <Map<String, dynamic>>[_line('المصنعية', 500)]), now: _now));
      expect(find.text('تفصيل السعر كما أُرسل: 2,000.50 ريال'), findsOneWidget);
      _noRounding('2,001');
      await _pumpIn(tester, QuoteLine(application: _offer(price: 1000, filedPrice: 2000, lines: <Map<String, dynamic>>[_line('المصنعية', 500)]), now: _now));
      expect(find.text('تفصيل السعر كما أُرسل: 2,000 ريال'), findsOneWidget, reason: 'CONTROL: whole');
    });
  });

  group('CLOCK-OFFERCARD: the offer card reads the app\'s pinned clock (quoteNow), not the phone\'s, where no clock is handed in', () {
    ServiceApplication period(String from, String to) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q1', 'contractorPhone': '', 'contractorName': 'مقاول', 'status': 'pending', 'price': 1000, 'durationDays': 31,
          'message': 'رسالتي للعميل', 'date': _ago(const Duration(days: 2)), 'startsOn': from, 'endsOn': to,
        });

    testWidgets('K1 with quoteNow pinned to 10 February 2031, a period inside 2031 says its days without a year', (WidgetTester tester) async {
      terms.quoteNow = () => DateTime.utc(2031, 2, 10, 9);
      await _pumpIn(tester, QuoteLine(application: period('2031-03-01', '2031-03-31')));
      expect(find.byKey(const ValueKey<String>('offerPeriod')), findsOneWidget);
      expect(_in('offerPeriod', 'من 1 مارس إلى 31 مارس · 31 يومًا'), findsOneWidget);
      expect(find.textContaining('2031'), findsNothing, reason: 'a day of this year says no year');
    });

    testWidgets('K2 CONTROL: with the same pinned clock, a period in 2032 says its year, on both ends', (WidgetTester tester) async {
      terms.quoteNow = () => DateTime.utc(2031, 2, 10, 9);
      await _pumpIn(tester, QuoteLine(application: period('2032-03-01', '2032-03-31')));
      expect(_in('offerPeriod', 'من 1 مارس 2032 إلى 31 مارس 2032 · 31 يومًا'), findsOneWidget);
    });

    testWidgets('K3 a clock handed in still wins over the pinned one: now = 2032 makes the 2032 period say no year, while quoteNow stays in 2031', (WidgetTester tester) async {
      terms.quoteNow = () => DateTime.utc(2031, 2, 10, 9);
      await _pumpIn(tester, QuoteLine(application: period('2032-03-01', '2032-03-31'), now: DateTime.utc(2032, 2, 10, 9)));
      expect(_in('offerPeriod', 'من 1 مارس إلى 31 مارس · 31 يومًا'), findsOneWidget);
    });
  });

  group('THE TALK\'S HEADER says the current price and the struck first one with their halalas', () {
    testWidgets('H1 «السعر الحالي: 1,000.50 ريال» and the first price 2,000.50 struck; CONTROL: 1,000 and 2,000', (WidgetTester tester) async {
      final ServiceApplication a = _offer(price: 1000.50, filedPrice: 2000.50, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 1000.50)]);
      await _pumpIn(tester, TalkHeader(application: a, viewerIsCustomer: true));
      expect(find.text('السعر الحالي: 1,000.50 ريال'), findsOneWidget);
      expect(find.text('2,000.50 ريال'), findsOneWidget);
      _noRounding('1,001');
      _noRounding('2,001');
      final ServiceApplication w = _offer(price: 1000, filedPrice: 2000, rounds: <Map<String, dynamic>>[_r('contractor', 'counter', price: 1000)]);
      await _pumpIn(tester, TalkHeader(application: w, viewerIsCustomer: true));
      expect(find.text('السعر الحالي: 1,000 ريال'), findsOneWidget);
      expect(find.text('2,000 ريال'), findsOneWidget);
    });
  });

  group('THE CONTRACTOR\'S «مسار عرضك» says the price sent, the parts and the milestones with their halalas', () {
    Future<void> journey(WidgetTester tester, ServiceApplication q) async {
      await _pumpIn(tester, QuoteJourney(application: q, project: support.offerTestRow(), myPhone: '', now: _now));
    }

    testWidgets('J1 «العرض كما أرسلته»: the sent price says «1,000.50 ريال»; CONTROL: a whole one says «1,000 ريال»', (WidgetTester tester) async {
      await journey(tester, _offer(price: 1000.50));
      expect(_in('quoteSentPrice', '1,000.50 ريال'), findsOneWidget);
      _noRounding('1,001');
      await journey(tester, _offer(price: 1000));
      expect(_in('quoteSentPrice', '1,000 ريال'), findsOneWidget);
    });

    testWidgets('J2 the breakdown: the parts say their halalas, and the sum line (4500.25 + 0.50) says «4,500.75 ريال»', (WidgetTester tester) async {
      await journey(tester, _offer(price: 20000, lines: <Map<String, dynamic>>[_line('المصنعية', 4500.25), _line('المواد', 0.50)]));
      expect(_in('quoteBreakdown', '4,500.25 ريال'), findsOneWidget);
      expect(_in('quoteBreakdown', '0.50 ريال'), findsOneWidget);
      expect(_in('quoteBreakdown', 'مجموع البنود 4,500.75 ريال لا يساوي السعر'), findsOneWidget);
      _noRounding('4,501');
      await journey(tester, _offer(price: 20000, lines: <Map<String, dynamic>>[_line('المصنعية', 4500.40), _line('المواد', 4499.60)]));
      expect(_in('quoteBreakdown', 'مجموع البنود 9,000 ريال لا يساوي السعر'), findsOneWidget);
      await journey(tester, _offer(price: 20000, lines: <Map<String, dynamic>>[_line('المصنعية', 4500), _line('المواد', 4500)]));
      expect(_in('quoteBreakdown', 'مجموع البنود 9,000 ريال لا يساوي السعر'), findsOneWidget, reason: 'CONTROL: whole');
    });

    testWidgets('J3 the milestones: each amount says its halalas (4500.40, 0.40), a whole one as before', (WidgetTester tester) async {
      await journey(tester, _offer(price: 9000.80, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 4500.40), _stage('k2', 'التشطيب', 4500.40)]));
      expect(find.text('4,500.40 ريال'), findsNWidgets(2));
      _noRounding('4,501');
      await journey(tester, _offer(price: 9000, stages: <Map<String, dynamic>>[_stage('k1', 'الحفر', 4500), _stage('k2', 'التشطيب', 4500)]));
      expect(find.text('4,500 ريال'), findsNWidgets(2), reason: 'CONTROL: whole');
    });
  });

  // ------------------------------------------------------------------------------------------------------- the customer's page

  Map<String, dynamic> wire(String by, String kind, {num price = 0}) =>
      <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': '', 'at': schedAgo(2)};

  Future<SchedStore> customerPage(WidgetTester tester, Map<String, dynamic> offer) async {
    userPhone = schedCustomer;
    final SchedStore store = SchedStore(offer);
    await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer));
    return store;
  }

  group('THE CUSTOMER\'S PAGE: the card, the talk, the hire sheet and the price sheets say the stored amounts with their halalas', () {
    testWidgets('C1 the contractor\'s counter 2,000.50 waits: the card, the header and the thread say it; the hire sheet lists it, with «قبول السعر 2,000.50 ريال»; '
        'the refusal sheet names it; «توظيف بـ …» and the confirm name it', (WidgetTester tester) async {
      await customerPage(tester, schedOffer(price: 2000.50, stages: false, rounds: <Map<String, dynamic>>[wire('contractor', 'counter', price: 2000.50)]));
      expect(_in('offerPriceStrip', '2,000.50 ريال'), findsOneWidget, reason: 'the card');
      expect(find.text('السعر الحالي: 2,000.50 ريال'), findsOneWidget, reason: 'the talk\'s header');
      expect(find.text('اقترح المقاول 2,000.50 ريال'), findsOneWidget, reason: 'the thread\'s sentence');
      _noRounding('2,001');
      await schedTap(tester, key('offerAccept-api:q1'));
      expect(find.descendant(of: key('hireItemPrice'), matching: find.text('اقترح المقاول سعرًا جديدًا: 2,000.50 ريال')), findsOneWidget, reason: 'the hire sheet\'s item');
      expect(find.descendant(of: key('hireItemPrice'), matching: find.text('قبول السعر 2,000.50 ريال')), findsOneWidget);
      _noRounding('2,001');
      await schedTap(tester, find.descendant(of: key('hireItemPrice'), matching: key('priceDecline')));
      expect(find.text('رفض السعر المقترح 2,000.50 ريال'), findsOneWidget, reason: 'the refusal sheet\'s line');
      await schedTap(tester, key('declineSheetSend'));
      expect(find.text('توظيف بـ 2,000.50 ريال (السعر الذي رفضته)'), findsOneWidget, reason: 'the hire button after the refusal');
      await schedTap(tester, key('hireSheetButton'));
      expect(find.text('سيتم قبول العرض بالسعر 2,000.50 ريال الذي رفضته. متابعة؟'), findsOneWidget);
      _noRounding('2,001');
    });

    testWidgets('C2 CONTROL: the same page at a whole 2,000 says «2,000 ريال» in every one of those places, exactly as before', (WidgetTester tester) async {
      await customerPage(tester, schedOffer(price: 2000, stages: false, rounds: <Map<String, dynamic>>[wire('contractor', 'counter', price: 2000)]));
      expect(_in('offerPriceStrip', '2,000 ريال'), findsOneWidget);
      expect(find.text('السعر الحالي: 2,000 ريال'), findsOneWidget);
      expect(find.text('اقترح المقاول 2,000 ريال'), findsOneWidget);
      await schedTap(tester, key('offerAccept-api:q1'));
      expect(find.descendant(of: key('hireItemPrice'), matching: find.text('اقترح المقاول سعرًا جديدًا: 2,000 ريال')), findsOneWidget);
      await schedTap(tester, find.descendant(of: key('hireItemPrice'), matching: key('priceDecline')));
      expect(find.text('رفض السعر المقترح 2,000 ريال'), findsOneWidget);
      await schedTap(tester, key('declineSheetSend'));
      expect(find.text('توظيف بـ 2,000 ريال (السعر الذي رفضته)'), findsOneWidget);
      await schedTap(tester, key('hireSheetButton'));
      expect(find.text('سيتم قبول العرض بالسعر 2,000 ريال الذي رفضته. متابعة؟'), findsOneWidget);
    });

    testWidgets('C3 the customer\'s own price 1,000.50 waits on the contractor (offer 2,000.50): the thread says «اقترحتَ 1,000.50 ريال» and the hire confirm names both',
        (WidgetTester tester) async {
      await customerPage(tester, schedOffer(price: 2000.50, stages: false, rounds: <Map<String, dynamic>>[wire('customer', 'counter', price: 1000.50)]));
      expect(find.text('اقترحتَ 1,000.50 ريال'), findsOneWidget);
      expect(_in('offerPriceStrip', '2,000.50 ريال'), findsOneWidget);
      await schedTap(tester, key('offerAccept-api:q1'));
      expect(find.textContaining('سعرك المقترح 1,000.50 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 2,000.50 ريال. متابعة؟'), findsOneWidget);
      _noRounding('1,001');
      _noRounding('2,001');
    });

    testWidgets('C3b nothing waits and the offer is 1,000.50: «قبول» asks to hire «بمبلغ 1,000.50 ريال»; CONTROL: a whole 1,000 says «بمبلغ 1,000 ريال»',
        (WidgetTester tester) async {
      await customerPage(tester, schedOffer(price: 1000.50, stages: false));
      await schedTap(tester, key('offerAccept-api:q1'));
      expect(find.textContaining('بمبلغ 1,000.50 ريال'), findsOneWidget);
      _noRounding('1,001');
      await customerPage(tester, schedOffer(price: 1000, stages: false));
      await schedTap(tester, key('offerAccept-api:q1'));
      expect(find.textContaining('بمبلغ 1,000 ريال'), findsOneWidget);
    });

    testWidgets('C4 the customer\'s «سعر آخر» sheet: «السعر الحالي 2,000.50 ريال», the contractor\'s price that crosses, and the big-jump warning name the stored price',
        (WidgetTester tester) async {
      await customerPage(tester, schedOffer(price: 2000.50, stages: false, rounds: <Map<String, dynamic>>[wire('contractor', 'counter', price: 2000.50)]));
      await schedTap(tester, find.text('سعر آخر'));
      expect(find.text('السعر الحالي 2,000.50 ريال'), findsOneWidget, reason: 'the sheet\'s line under its title');
      await tester.enterText(key('priceSheetPrice'), '5000');
      await tester.enterText(key('priceSheetMessage'), 'بعد المعاينة');
      await tester.pump();
      expect(find.text('سعر المقاول 2,000.50 ريال لا يزيد على ما كتبته. اقبله مباشرة بدل اقتراح سعر أعلى.'), findsOneWidget, reason: 'the price that crosses');
      await schedTap(tester, key('priceSheetSend'));
      expect(find.text('يختلف هذا السعر كثيرًا عن السعر الحالي 2,000.50 ريال. تأكد من الرقم قبل الإرسال.'), findsOneWidget, reason: 'the big-jump warning');
      expect(find.byKey(const ValueKey<String>('priceConfirmFigure')), findsOneWidget);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('priceConfirmFigure'))).data, '5,000 ريال', reason: 'the typed whole price, as it was');
      _noRounding('2,001');
    });

    testWidgets('C5 the customer\'s first price over an offer of 1,000.50 with nothing waiting: «سعر العرض الحالي 1,000.50 ريال لا يزيد على ما كتبته …»',
        (WidgetTester tester) async {
      await customerPage(tester, schedOffer(price: 1000.50, stages: false));
      await schedTap(tester, key('offerCounter-api:q1'));
      expect(find.text('السعر الحالي 1,000.50 ريال'), findsOneWidget);
      await tester.enterText(key('priceSheetPrice'), '2000');
      await tester.pump();
      expect(find.text('سعر العرض الحالي 1,000.50 ريال لا يزيد على ما كتبته. يمكنك قبول العرض مباشرة من بطاقته.'), findsOneWidget);
      _noRounding('1,001');
    });
  });

  // ------------------------------------------------------------------------------------------------------ the contractor's sheets

  Future<SchedStore> contractorPage(WidgetTester tester, Map<String, dynamic> offer) async {
    userPhone = schedContractor;
    final SchedStore store = SchedStore(offer);
    await schedPump(tester, schedPublicProject(), SchedCubit(store, schedContractor));
    return store;
  }

  group('THE CONTRACTOR\'S price sheet says the customer\'s price, the offer\'s price and the old cost lines with their halalas', () {
    testWidgets('S1 the customer\'s 1,000.50 waits on the contractor (offer 3,000.50): «سعر العميل المقترح 1,000.50 ريال», «السعر الحالي 3,000.50 ريال», and the price that crosses',
        (WidgetTester tester) async {
      await contractorPage(tester, schedOffer(price: 3000.50, stages: false, rounds: <Map<String, dynamic>>[wire('customer', 'counter', price: 1000.50)]));
      await schedTap(tester, find.text('سعر آخر'));
      expect(find.text('سعر العميل المقترح 1,000.50 ريال'), findsOneWidget, reason: 'the waiting line');
      expect(find.text('السعر الحالي 3,000.50 ريال'), findsOneWidget);
      await tester.enterText(key('priceSheetPrice'), '500');
      await tester.pump();
      expect(find.text('العميل اقترح 1,000.50 ريال، وهو لا يقل عن السعر الذي كتبته. اقبله مباشرة بدل اقتراح سعر أقل.'), findsOneWidget);
      expect(find.descendant(of: key('priceCrossAccept'), matching: find.text('قبول السعر 1,000.50 ريال')), findsOneWidget);
      _noRounding('1,001');
      _noRounding('3,001');
    });

    testWidgets('S2 an old offer\'s cost lines (read only) in the sheet say their halalas: 4500.40 and 4499.60', (WidgetTester tester) async {
      final Map<String, dynamic> offer = schedOffer(price: 9000, stages: false, rounds: <Map<String, dynamic>>[wire('customer', 'counter', price: 8000)]);
      offer['priceLines'] = <Map<String, dynamic>>[
        <String, dynamic>{'label': 'المصنعية', 'amount': 4500.40, 'legacy': true},
        <String, dynamic>{'label': 'المواد', 'amount': 4499.60, 'legacy': true},
      ];
      await contractorPage(tester, offer);
      await schedTap(tester, find.text('سعر آخر'));
      final Finder lines = find.byKey(const ValueKey<String>('priceSheetLegacyLine'));
      expect(lines, findsNWidgets(2));
      expect(<String?>[for (final Element e in lines.evaluate()) (e.widget as Text).data], <String?>['4,500.40 ريال', '4,499.60 ريال']);
    });

    testWidgets('S3 CONTROL: whole cost lines say «4,500 ريال» as before', (WidgetTester tester) async {
      final Map<String, dynamic> offer = schedOffer(price: 9000, stages: false, rounds: <Map<String, dynamic>>[wire('customer', 'counter', price: 8000)]);
      offer['priceLines'] = <Map<String, dynamic>>[
        <String, dynamic>{'label': 'المصنعية', 'amount': 4500, 'legacy': true},
        <String, dynamic>{'label': 'المواد', 'amount': 4500, 'legacy': true},
      ];
      await contractorPage(tester, offer);
      await schedTap(tester, find.text('سعر آخر'));
      expect(<String?>[for (final Element e in find.byKey(const ValueKey<String>('priceSheetLegacyLine')).evaluate()) (e.widget as Text).data],
          <String?>['4,500 ريال', '4,500 ريال']);
    });
  });

  // ------------------------------------------------------------------------------------- the contractor's own offer and its sheets

  group('THE CONTRACTOR\'S OWN OFFER: the re-split sheet\'s sum line, the details sheet and the «حدد مواعيد التنفيذ» sheet say the stored amounts with their halalas', () {
    support.offerTestHooks();

    testWidgets('R1 the re-split of an agreed 9,000.50 over milestones 4,500 + 4,500: the sum line says «المجموع 9,000 من 9,000.50 ريال · المتبقي 0.50 ريال»',
        (WidgetTester tester) async {
      final support.OfferTestEdits edits = support.OfferTestEdits();
      await support.pumpOfferPage(
          tester,
          support.OfferTestQuotes()
            ..mine = support.offerTestOffer(
                price: 9000.50, rounds: support.offerTestAgreedRounds(price: 9000.50), stages: support.offerTestStages(amounts: <num>[4500, 4500])),
          edits);
      final Finder door = support.keyed('quoteResplitButton');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await support.frames(tester, 8);
      expect(tester.widget<Text>(support.keyed('priceSheetStagesSum')).data, 'المجموع 9,000 من 9,000.50 ريال · المتبقي 0.50 ريال');
      _noRounding('9,001');
    });

    testWidgets('D1 «تحديث التفاصيل»: the milestones\' and the parts\' amounts (read only) say their halalas, a whole one as before', (WidgetTester tester) async {
      await support.pumpOfferPage(
          tester,
          support.OfferTestQuotes()
            ..mine = support.offerTestOffer(
                price: 9000.80, mode: 'parts', stages: support.offerTestStages(amounts: <num>[4500.40, 4500.40]), lines: support.offerTestLines(amounts: <num>[4500.40, 4500.40])),
          support.OfferTestEdits());
      final Finder door = support.keyed('quoteUpdateDetails');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await support.frames(tester, 8);
      String info(String key) => tester.widget<Text>(support.keyed(key)).data!;
      expect(info('detailsSheetStageInfo-k1').startsWith('4,500.40 ريال'), isTrue, reason: info('detailsSheetStageInfo-k1'));
      expect(info('detailsSheetStageInfo-k2').startsWith('4,500.40 ريال'), isTrue);
      expect(info('detailsSheetPartInfo-1'), '4,500.40 ريال');
      expect(info('detailsSheetPartInfo-2'), '4,500.40 ريال');
      expect(find.descendant(of: support.keyed('detailsSheetPartInfo-1'), matching: find.textContaining('4,501')), findsNothing);
    });

    testWidgets('D2 CONTROL: whole milestones 25,000 + 15,000 and parts say «25,000 ريال» / «15,000 ريال» exactly as before', (WidgetTester tester) async {
      await support.pumpOfferPage(
          tester,
          support.OfferTestQuotes()..mine = support.offerTestOffer(price: 40000, mode: 'parts', stages: support.offerTestStages(), lines: support.offerTestLines()),
          support.OfferTestEdits());
      final Finder door = support.keyed('quoteUpdateDetails');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await support.frames(tester, 8);
      String info(String key) => tester.widget<Text>(support.keyed(key)).data!;
      expect(info('detailsSheetStageInfo-k1').startsWith('25,000 ريال'), isTrue);
      expect(info('detailsSheetStageInfo-k2').startsWith('15,000 ريال'), isTrue);
      expect(info('detailsSheetPartInfo-1'), '25,000 ريال');
      expect(info('detailsSheetPartInfo-2'), '15,000 ريال');
    });

    testWidgets('D3 an old offer\'s cost lines (read only) in the details sheet say their halalas', (WidgetTester tester) async {
      await support.pumpOfferPage(
          tester,
          support.OfferTestQuotes()
            ..mine = support.offerTestOffer(price: 9000, lines: <Map<String, dynamic>>[
              <String, dynamic>{'label': 'المصنعية', 'amount': 4500.40, 'legacy': true},
              <String, dynamic>{'label': 'المواد', 'amount': 4499.60, 'legacy': true},
            ]),
          support.OfferTestEdits());
      final Finder door = support.keyed('quoteUpdateDetails');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await support.frames(tester, 8);
      final Finder lines = support.keyed('detailsSheetLegacyLine');
      expect(<String?>[for (final Element e in lines.evaluate()) (e.widget as Text).data], <String?>['4,500.40 ريال', '4,499.60 ريال']);
    });

    testWidgets('P1 «حدد مواعيد التنفيذ» over a price that stands (1,000.50): the standing price, the parts, the milestones and the footer say their halalas',
        (WidgetTester tester) async {
      // An offer with a length and no dates (an offer from before the period): its price stands, its dates are owed.
      final ServiceApplication mine = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q-1', 'contractorPhone': support.offerTestMe, 'status': 'pending', 'price': 9000.80, 'filedPrice': 9000.80, 'message': 'عرض',
        'date': '2026-10-25T10:00:00.000Z', 'negotiation': 'none', 'rounds': <Map<String, dynamic>>[], 'durationDays': 21, 'priceMode': 'parts',
        'proposedStages': support.offerTestStages(amounts: <num>[4500.40, 4500.40]),
        'priceLines': support.offerTestLines(amounts: <num>[4500.40, 4500.40]),
      });
      await support.pumpOfferPage(tester, support.OfferTestQuotes()..mine = mine, support.OfferTestEdits());
      final Finder door = support.keyed('quoteSetDates');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await support.frames(tester, 8);
      expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the sheet rose');
      String shown(String key) => tester.widget<Text>(support.keyed(key)).data!;
      expect(shown('setPriceStandingPrice'), '9,000.80 ريال');
      expect(shown('setPriceStageAmount-0'), '4,500.40 ريال');
      expect(shown('setPriceStageAmount-1'), '4,500.40 ريال');
      expect(find.descendant(of: find.byType(QuoteFormSheet), matching: find.textContaining('9,000.80 ريال')), findsWidgets, reason: 'the footer\'s one line says it too');
      expect(find.descendant(of: find.byType(QuoteFormSheet), matching: find.textContaining('9,001')), findsNothing);
    });
  });

  // ------------------------------------------------------------------------------------------------------------- the offer sheet

  group('THE NEW OFFER\'S SHEET: «عروضك السابقة» says the earlier prices with their halalas', () {
    MyOffer earlier(num price, {String status = 'pending'}) => MyOffer(
          application: ServiceApplication.fromJson(<String, dynamic>{
            'apiId': 'e$price', 'contractorPhone': '', 'status': status, 'price': price, 'message': 'عرض', 'date': '2026-10-25T10:00:00.000Z',
          }),
          customerPhone: '',
          serviceDate: '2026-10-25',
        );

    Future<void> sheet(WidgetTester tester, List<MyOffer> offers) async {
      tester.view.devicePixelRatio = 3;
      tester.view.physicalSize = const Size(400 * 3, 2400 * 3);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: QuoteFormSheet(
                initial: const QuoteSheetValues(lines: <QuotePriceLine>[]),
                today: '2026-11-24',
                history: BidHistory.of(offers),
                onSend: (QuoteSheetValues v) async {},
              ),
            ),
          ),
        ),
      ));
      for (int i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('B1 the range says «من 1,000.50 إلى 3,000.50 ريال» and the accepted ones «من 2,000.50 إلى 3,000.50 ريال»', (WidgetTester tester) async {
      await sheet(tester, <MyOffer>[earlier(1000.50), earlier(3000), earlier(2000.50, status: 'approved'), earlier(3000.50, status: 'approved')]);
      expect(find.text('عروضك السابقة: من 1,000.50 إلى 3,000.50 ريال'), findsOneWidget);
      expect(find.text('المقبولة منها: من 2,000.50 إلى 3,000.50 ريال'), findsOneWidget);
      _noRounding('1,001');
    });

    testWidgets('B2 a lone accepted price says «المقبولة منها: 2,000.50 ريال»; CONTROL: whole prices say «من 1,000 إلى 3,000 ريال» and «المقبولة منها: 2,000 ريال»',
        (WidgetTester tester) async {
      await sheet(tester, <MyOffer>[earlier(1000.50), earlier(2000.50, status: 'approved')]);
      expect(find.text('عروضك السابقة: من 1,000.50 إلى 2,000.50 ريال'), findsOneWidget);
      expect(find.text('المقبولة منها: 2,000.50 ريال'), findsOneWidget);
      await sheet(tester, <MyOffer>[earlier(1000), earlier(3000), earlier(2000, status: 'approved')]);
      expect(find.text('عروضك السابقة: من 1,000 إلى 3,000 ريال'), findsOneWidget);
      expect(find.text('المقبولة منها: 2,000 ريال'), findsOneWidget);
    });
  });
}
