// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A refused offer and a withdrawn offer are closed for good, and both sides' cards say so in their path (the owner, 23 Nov 2026,
// first-hand: «When the user refuse you have to show in the stepper of each side card that the user refused the offer», «The
// stepper looks bad in the user side make it like the contractor side», of a withdrawal «the stepper in the user offers card
// should show it and you have to list them at the end of the user publisher offers page they should be in the buttom»; 0510).
// Held here:
//   * the customer's card draws «مسار العرض» on every offer, talked over or not, in the contractor's path's steps (PathStep):
//     the offer sent first, each move of the talk, the visit in play with its card in its step, and the outcome LAST — its
//     decision while it waits, and what became of it: accepted, refused (closed), not picked, withdrawn (closed);
//   * the contractor's own path says the same, in the contractor's words;
//   * a withdrawn offer is listed after every other, the refused and the turned-out ones included, in every order.
// Every word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/path_step.dart';

final DateTime _now = DateTime(2026, 11, 23, 12);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

ServiceApplication _offer(String status,
        {String id = 'q', bool lostToHire = false, int hoursAgo = 5, num price = 40000, List<Map<String, dynamic>>? rounds}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorPhone': '', 'contractorName': 'مقاول $id', 'status': status, 'price': price, 'durationDays': 0,
      // A period: an offer with none says «المدة بعد المعاينة» (offrw B2, CO5) and waits on «حدد السعر», which these tests are not about.
      'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'message': 'عرض', 'date': _ago(Duration(hours: hoursAgo)), 'lostToHire': lostToHire,
      if (rounds != null) 'rounds': rounds,
    });

Future<void> _pump(WidgetTester tester, Widget child) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: SizedBox(width: 360, child: child))),
      ),
    ),
  ));
  await tester.pump();
}

String? _text(String key) {
  final Finder f = find.byKey(ValueKey<String>(key));
  return f.evaluate().isEmpty ? null : (f.evaluate().single.widget as Text).data;
}

/// The path's steps, top to bottom: each [PathStep]'s title.
List<String> _steps(WidgetTester tester) {
  final List<PathStep> steps = tester.widgetList<PathStep>(find.byType(PathStep)).toList();
  steps.sort((PathStep a, PathStep b) =>
      tester.getTopLeft(find.byWidget(a)).dy.compareTo(tester.getTopLeft(find.byWidget(b)).dy));
  return <String>[for (final PathStep s in steps) s.title];
}

void main() {
  group('the customer\'s card: «مسار العرض» on every offer, its outcome last', () {
    for (final ({String status, bool lost, String title, String sub, bool now}) c
        in <({String status, bool lost, String title, String sub, bool now})>[
      (status: 'pending', lost: false, title: 'قرارك', sub: 'اقبل العرض أو ارفضه', now: false),
      (status: 'approved', lost: false, title: 'قبلت هذا العرض', sub: 'تواصل مع المقاول في المحادثة لبدء التنفيذ', now: true),
      (
        status: 'rejected',
        lost: false,
        title: 'رفضت هذا العرض',
        sub: 'أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك',
        now: true,
      ),
      (status: 'rejected', lost: true, title: 'اخترت عرضًا آخر', sub: 'أُغلق هذا العرض بعد قبولك عرضًا آخر', now: true),
      (
        status: 'withdrawn',
        lost: false,
        title: 'المقاول سحب عرضه',
        sub: 'لم يعد بإمكانك قبول هذا العرض، ولا يمكن للمقاول التقديم على مشروعك مرة أخرى',
        now: true,
      ),
    ]) {
      testWidgets('${c.status}${c.lost ? ' (not picked)' : ''}, with no price talk: the offer sent, then «${c.title}»',
          (WidgetTester tester) async {
        await _pump(tester, NegotiationThread(application: _offer(c.status, lostToHire: c.lost), viewerIsCustomer: true, now: _now));
        expect(_text('offerPathTitle'), 'مسار العرض');
        expect(_steps(tester), <String>['أرسل المقاول عرضه بـ 40,000 ريال · من 1 ديسمبر إلى 31 ديسمبر', c.title]);
        expect(_text('offerPathOutcomeSub'), c.sub);
        expect(tester.widget<PathStep>(find.byKey(const ValueKey<String>('offerPathOutcome'))).now, c.now);
        expect(tester.widget<PathStep>(find.byKey(const ValueKey<String>('offerPathOutcome'))).last, isTrue);
        // No talk, so no price header and no state line.
        expect(find.byKey(const ValueKey<String>('talkCurrent')), findsNothing);
        expect(find.byKey(const ValueKey<String>('talkState')), findsNothing);
      });
    }

    // B-R-1: over a project that is closed the offer cannot be accepted (the card's lock line says so), so the decision step does not tell her to.
    testWidgets('a PENDING offer over a CLOSED project: her last step says to reopen first, or refuse; the title stays «قرارك»',
        (WidgetTester tester) async {
      await _pump(tester, NegotiationThread(application: _offer('pending'), viewerIsCustomer: true, projectClosed: true, now: _now));
      expect(_steps(tester), <String>['أرسل المقاول عرضه بـ 40,000 ريال · من 1 ديسمبر إلى 31 ديسمبر', 'قرارك']);
      expect(_text('offerPathOutcomeSub'), 'أعد فتح المشروع لقبول العرض، أو ارفضه');
      expect(find.text('اقبل العرض أو ارفضه'), findsNothing);
    });

    testWidgets('the same offer over an OPEN project keeps «اقبل العرض أو ارفضه»; the contractor\'s and a closed offer\'s steps do not follow the project',
        (WidgetTester tester) async {
      await _pump(tester, NegotiationThread(application: _offer('pending'), viewerIsCustomer: true, now: _now));
      expect(_text('offerPathOutcomeSub'), 'اقبل العرض أو ارفضه');
      // The contractor reads the customer's decision, whatever the project: he does not decide it.
      await _pump(tester, NegotiationThread(application: _offer('pending'), viewerIsCustomer: false, projectClosed: true, now: _now));
      expect(_text('offerPathOutcomeSub'), 'يقبل العرض أو يختار غيره');
      // An offer that is no longer pending says what became of it, the project's state apart.
      await _pump(tester, NegotiationThread(application: _offer('rejected'), viewerIsCustomer: true, projectClosed: true, now: _now));
      expect(_text('offerPathOutcomeSub'), 'أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك');
    });

    testWidgets('a talked-over offer the customer then refused: the moves in order, the visit, then «رفضت هذا العرض» last',
        (WidgetTester tester) async {
      final ServiceApplication q = _offer('rejected', rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 36000, 'note': 'ميزانيتي محدودة', 'at': _ago(const Duration(hours: 4))},
        <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 38000, 'at': _ago(const Duration(hours: 3))},
      ]);
      await _pump(tester, NegotiationThread(
        application: q,
        viewerIsCustomer: true,
        now: _now,
        visit: const Text('بطاقة المعاينة', key: ValueKey<String>('aVisitCard')),
      ));
      // The price moved and the server did not say what it was sent at, so the first step names none (offeredTerms).
      expect(_steps(tester), <String>[
        'أرسل المقاول عرضه · من 1 ديسمبر إلى 31 ديسمبر',
        'اقترحتَ 36,000 ريال',
        'اقترح المقاول 38,000 ريال',
        'زيارة الموقع',
        'رفضت هذا العرض',
      ]);
      // The customer's message, in its bubble, in its own move's step.
      expect(find.descendant(of: find.byKey(const ValueKey<String>('talkNote1')), matching: find.text('«ميزانيتي محدودة»')),
          findsOneWidget);
      // The visit's card sits in the visit's step.
      expect(find.descendant(of: find.byKey(const ValueKey<String>('offerPathVisit')), matching: find.byKey(const ValueKey<String>('aVisitCard'))),
          findsOneWidget);
      expect(_text('offerPathOutcomeSub'), 'أُغلق العرض، فلا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك');
    });

    testWidgets('the contractor\'s price waiting on the customer: the answers sit in that move\'s step, which is the one drawn now',
        (WidgetTester tester) async {
      final ServiceApplication q = _offer('pending', rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 38000, 'at': _ago(const Duration(hours: 3))},
      ]);
      await _pump(tester, NegotiationThread(
        application: q,
        viewerIsCustomer: true,
        now: _now,
        answers: const Text('الأجوبة', key: ValueKey<String>('theAnswers')),
      ));
      expect(find.descendant(of: find.byKey(const ValueKey<String>('talkMove1')), matching: find.byKey(const ValueKey<String>('theAnswers'))),
          findsOneWidget);
      expect(tester.widget<PathStep>(find.byKey(const ValueKey<String>('talkMove1'))).now, isTrue);
      expect(_text('talkState'), 'بانتظار ردك');
      expect(_steps(tester).last, 'قرارك');
    });
  });

  group('the contractor\'s own words for the same outcomes', () {
    for (final ({String status, bool lost, String title, String sub}) c in <({String status, bool lost, String title, String sub})>[
      (status: 'rejected', lost: false, title: 'رفض العميل عرضك', sub: 'أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع'),
      (status: 'withdrawn', lost: false, title: 'سحبت العرض', sub: 'لم يعد العميل يستطيع قبول هذا العرض، ولا يمكنك التقديم على هذا المشروع مرة أخرى'),
      (status: 'rejected', lost: true, title: 'اختار العميل عرضًا آخر', sub: 'شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله'),
    ]) {
      testWidgets('${c.status}${c.lost ? ' (not picked)' : ''}: «${c.title}»', (WidgetTester tester) async {
        await _pump(tester, NegotiationThread(application: _offer(c.status, lostToHire: c.lost), viewerIsCustomer: false, now: _now));
        expect(_text('offerPathTitle'), 'مسار عرضك');
        expect(_steps(tester).last, c.title);
        expect(_text('offerPathOutcomeSub'), c.sub);
      });
    }
  });

  group('the customer\'s list: withdrawn offers last of all', () {
    final List<ServiceApplication> rows = <ServiceApplication>[
      _offer('withdrawn', id: 'w-new', hoursAgo: 1, price: 1000),
      _offer('rejected', id: 'r', hoursAgo: 2, price: 2000),
      _offer('pending', id: 'p', hoursAgo: 3, price: 90000),
      _offer('withdrawn', id: 'w-old', hoursAgo: 6, price: 500),
      _offer('rejected', id: 'np', hoursAgo: 7, price: 3000, lostToHire: true),
      _offer('pending', id: 'p2', hoursAgo: 8, price: 50000),
    ];
    for (final QuoteSort sort in QuoteSort.values) {
      test('by ${sort.name}: the waiting ones, then the refused and the turned-out, then the withdrawn', () {
        final List<String> ids = <String>[for (final ServiceApplication a in sortApplications(rows, sort, now: _now)) a.apiId];
        expect(ids.sublist(0, 2).toSet(), <String>{'p', 'p2'});
        expect(ids.sublist(2, 4).toSet(), <String>{'r', 'np'});
        expect(ids.sublist(4).toSet(), <String>{'w-new', 'w-old'}, reason: 'withdrawn last, whatever the order');
      });
    }
  });

  // The visit's step names the day on Riyadh's clock, as the visit's card and the contractor's path do (70af5f945, pathwalk
  // B01): 22:30 UTC on the 23rd is 01:30 on the 24th in Riyadh, so a step drawn from the UTC instant said the 23rd.
  group('the visit\'s step says Riyadh\'s day, on either side', () {
    ServiceApplication visitOffer(String status, {required bool byMe}) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q', 'contractorPhone': '', 'contractorName': 'مقاول', 'status': 'pending', 'price': 40000,
          'durationDays': 0, 'message': 'عرض', 'date': _ago(const Duration(hours: 5)),
          'visitAt': '2026-11-23T22:30:00.000Z', 'visitStatus': status, 'visitProposedByMe': byMe,
        });
    String? visitSub(WidgetTester tester) =>
        tester.widget<PathStep>(find.byKey(const ValueKey<String>('offerPathVisit'))).sub;

    for (final bool customer in <bool>[true, false]) {
      final String side = customer ? 'the customer' : 'the contractor';
      testWidgets('$side, proposed by the other: «24 نوفمبر — بانتظار تأكيدك»', (WidgetTester tester) async {
        await _pump(tester, NegotiationThread(
          application: visitOffer('proposed', byMe: false),
          viewerIsCustomer: customer,
          now: _now,
          visit: const SizedBox.shrink(),
        ));
        expect(visitSub(tester), '24 نوفمبر — بانتظار تأكيدك', reason: 'the day in Riyadh, not the UTC 23rd');
      });
      testWidgets('$side, confirmed: «24 نوفمبر»', (WidgetTester tester) async {
        await _pump(tester, NegotiationThread(
          application: visitOffer('confirmed', byMe: true),
          viewerIsCustomer: customer,
          now: _now,
          visit: const SizedBox.shrink(),
        ));
        expect(visitSub(tester), '24 نوفمبر');
      });
    }
  });
}
