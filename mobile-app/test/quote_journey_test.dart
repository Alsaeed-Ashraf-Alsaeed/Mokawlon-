// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عرضي على هذا المشروع», design C (the owner, 16 Nov 2026: «C», of seven rendered): the offer's path («مسار عرضك»)
// in the order things happened, the step that waits on the contractor holding its buttons, then the offer as sent, its
// stages and its message. Each rule with a fixture where the wrong answer exists.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/offer_path.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';

const String _me = '+966500000001';
final DateTime _now = DateTime(2026, 11, 16, 12);

String _at(Duration ago) => _now.subtract(ago).toIso8601String();

AskedService _project({int offers = 5}) => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p1', 'customerPhone': '', 'date': _at(const Duration(days: 3)), 'isOpen': true, 'status': 'open',
      'location': 'الرياض', 'services': <String>['سباك'], 'applicationsCount': offers,
    });

ServiceApplication _q({
  String status = 'pending',
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  Map<String, dynamic> extra = const <String, dynamic>{},
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': _me, 'status': status, 'price': 36000, 'durationDays': 21, 'validDays': 14,
      'date': _at(const Duration(days: 2)), 'message': 'رسالتي للعميل', 'rounds': rounds,
      if (rounds.isNotEmpty) 'negotiation': 'countered',
      ...extra,
    });

Map<String, dynamic> _ask(num price, {String note = 'هل يمكن أقل؟'}) =>
    <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': price, 'note': note, 'at': _at(const Duration(hours: 5))};

/// The contractor's path as the page draws it ([offerPathItems], the list the customer's card draws too).
List<OfferPathItem> _items(ServiceApplication q, {Widget? answers, Widget? visit, Widget? outcome, int offers = 5}) =>
    offerPathItems(q,
        viewerIsCustomer: false,
        now: _now,
        myPhone: _me,
        others: offers,
        projectClosed: !_project(offers: offers).isOpen,
        answers: answers,
        visit: visit,
        outcome: outcome);

List<String> _titles(ServiceApplication q, {Widget? answers, Widget? visit, Widget? outcome, int offers = 5}) =>
    _items(q, answers: answers, visit: visit, outcome: outcome, offers: offers).map((OfferPathItem s) => s.title).toList();

Future<void> _pump(WidgetTester tester, ServiceApplication q, {Widget? answers, Widget? visit, Widget? outcome}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(400 * 3, 3000 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: SingleChildScrollView(
            child: QuoteJourney(
                application: q, project: _project(), myPhone: _me, now: _now, answers: answers, visit: visit, outcome: outcome),
          ),
        ),
      ),
    ),
  ));
}

void main() {
  test('THE PATH, in order: sent (price, days, among how many), each exchange, then the customer\'s decision; one offer '
      'alone says no «بين»', () {
    final List<OfferPathItem> steps = _items(_q(rounds: <Map<String, dynamic>>[_ask(32000)]));
    // price talks (owner 18 Nov): the moves read as sentences, the card's words («اقترح العميل …», «اقترحتَ …», «بانتظار رد المقاول»);
    // the offer's own step says what it was sent at, as the customer's card does (offrw B2: one path builder for both sides).
    expect(steps.map((OfferPathItem s) => s.title).toList(),
        <String>['أرسلتَ عرضك بـ 36,000 ريال · 21 يومًا', 'اقترح العميل 32,000 ريال', 'قرار العميل']);
    expect(steps.first.when, startsWith('منذ '), reason: 'the offer sent keeps its date, at the end of its title row');
    expect(steps.first.sub, 'بين 5 عروض', reason: 'and the line under it is only how many offers it stands among');
    // No «صالح حتى»: an offer never expires (the owner, 16 Nov 2026: «the offer should never expire»).
    expect(steps.last.sub, 'يقبل العرض أو يختار غيره');
    expect(_items(_q(), offers: 1).first.sub, isNot(contains('بين')));
  });

  test('THE STEP THAT WAITS: the customer\'s counter holds the answers only while the answer is the contractor\'s; a '
      'counter of the contractor\'s own waits on the customer and holds nothing', () {
    const Widget answers = SizedBox(key: ValueKey<String>('answers'));
    OfferPathItem at(ServiceApplication q, int i) => _items(q, answers: answers)[i];
    final OfferPathItem theirs = at(_q(rounds: <Map<String, dynamic>>[_ask(32000)]), 1);
    expect(theirs.now, isTrue);
    expect(theirs.child, same(answers));
    final OfferPathItem mine = at(
        _q(rounds: <Map<String, dynamic>>[
          _ask(32000),
          <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 34000, 'at': _at(const Duration(hours: 2))},
        ]),
        2);
    // price talks (owner 18 Nov): the moves read as sentences, the card's words («اقترح العميل …», «اقترحتَ …», «بانتظار رد المقاول»).
    expect(mine.title, 'اقترحتَ 34,000 ريال');
    expect(mine.now, isFalse);
    expect(mine.child, isNull);
    expect(at(_q(status: 'rejected', rounds: <Map<String, dynamic>>[_ask(32000)]), 1).child, isNull,
        reason: 'a rejected quote answers nothing');
  });

  test('THE OUTCOME replaces the decision: accepted (with its commission), another chosen, withdrawn; an old offer still waits on the decision',
      () {
    const Widget outcome = SizedBox(key: ValueKey<String>('outcome'));
    expect(_titles(_q(status: 'approved'), outcome: outcome).last, 'العميل قبل عرضك');
    expect(_items(_q(status: 'approved'), outcome: outcome).last.child, same(outcome));
    // Refused on its own, and turned out by a hire of another (the owner, 17 Nov 2026: «refused or better status (not picked)»).
    expect(_titles(_q(status: 'rejected')).last, 'رفض العميل عرضك');
    expect(_titles(_q(status: 'rejected', extra: <String, dynamic>{'lostToHire': true})).last, 'اختار العميل عرضًا آخر');
    expect(_titles(_q(status: 'withdrawn')).last, 'سحبت العرض');
    // Sent twenty days ago with a fourteen-day window: still «قرار العميل», never «انتهت صلاحية العرض».
    expect(_titles(_q(extra: <String, dynamic>{'date': _at(const Duration(days: 20))})).last, 'قرار العميل');
  });

  test('THE VISIT has a step only where its card is drawn; whose proposal it is says who waits', () {
    const Widget card = SizedBox();
    final DateTime at = _now.add(const Duration(days: 2));
    ServiceApplication visit(bool mine) =>
        _q(extra: <String, dynamic>{'visitAt': at.toIso8601String(), 'visitStatus': 'proposed', 'visitProposedByMe': mine});
    expect(_titles(visit(false)), isNot(contains('العميل اقترح زيارة الموقع')), reason: 'no card: no step');
    final OfferPathItem theirs = _items(visit(false), visit: card)[1];
    expect(theirs.title, 'العميل اقترح زيارة الموقع');
    expect(theirs.sub, '18 نوفمبر — بانتظار تأكيدك');
    expect(theirs.now, isTrue);
    final OfferPathItem mine = _items(visit(true), visit: card)[1];
    expect(mine.title, 'اقترحت زيارة الموقع');
    expect(mine.now, isFalse);
  });

  testWidgets('THE PAGE: the status at the path\'s head, «بانتظار ردك» in the step that waits, the offer\'s price with no tax '
      'line, the breakdown\'s shares, the stages\' shares, and the message', (WidgetTester tester) async {
    await _pump(
      tester,
      _q(rounds: <Map<String, dynamic>>[_ask(32000)], extra: <String, dynamic>{
        'vat': 'excluded', 'vatRate': 15, 'materials': 'included',
        'costLabour': 18000, 'costMaterials': 18000,
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'id': 's1', 'title': 'المرحلة الأولى', 'amount': 9000, 'durationDays': 7},
          <String, dynamic>{'id': 's2', 'title': 'المرحلة الثانية', 'amount': 27000, 'durationDays': 14},
        ],
      }),
      answers: const Text('الأزرار'),
    );
    expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteJourneyStatus')), matching: find.text('عرضك قيد المراجعة')),
        findsOneWidget);
    expect(find.byKey(const ValueKey<String>('quoteStepWaitsOnYou')), findsOneWidget);
    expect(find.text('الأزرار'), findsOneWidget);
    // An offer stored «غير شامل الضريبة» shows no tax at all (the owner, 18 Nov 2026), while the section that held
    // the lines is drawn: its price row is on screen.
    expect(find.byKey(const ValueKey<String>('quoteOfferPrice')), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('quoteSentPayable')), findsNothing);
    expect(find.textContaining('ضريب', findRichText: true), findsNothing);
    expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteBreakdown')), matching: find.text('50%')),
        findsNWidgets(2));
    expect(find.text('7 أيام · 25% من السعر'), findsOneWidget);
    expect(find.text('14 يومًا · 75% من السعر'), findsOneWidget);
    expect(find.text('رسالتي للعميل'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('NOTHING WAITS on a rejected quote: no «بانتظار ردك», no buttons', (WidgetTester tester) async {
    await _pump(tester, _q(status: 'rejected', rounds: <Map<String, dynamic>>[_ask(32000)]), answers: const Text('الأزرار'));
    expect(find.byKey(const ValueKey<String>('quoteStepWaitsOnYou')), findsNothing);
    expect(find.text('الأزرار'), findsNothing);
  });
}
