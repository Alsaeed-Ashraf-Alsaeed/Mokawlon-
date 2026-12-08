// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The ONE path both sides draw (offrw B2, push 4a; plan §6.6, §3.4, §13.1 items 10-11): the offer sent, every price round and every
// other step of the offer merged by their moment, the visit by its own, what is still owed, the outcome. Held here
// (APP-PATH, APP-PATH-LEGACY-DAYS, APP-PATH-VISIT-ENDED, APP-PATH-TIE, APP-CHANGE-DATE drawn, APP-LEGACY-DURATION):
//   * every step's words, to the customer and to the contractor, written out here and never read from the code;
//   * the order: rounds and steps by `at`, ties by (kind, ordinal), the ordinals that skip, the visit by ITS moment;
//   * what an offer sent with no price or no period says, and the pseudo-step that waits for «حدد السعر»;
//   * «سعر جديد» from the start, and the sections of the contractor's page;
//   * the longest wording at 320 and 360 wide, at text scale 1.0 and 1.3 (one test per size).
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar;
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/offer_path.dart';
import 'package:real_state/ui/widgets/project_card.dart' show offersCountLabel;
import 'package:real_state/ui/widgets/quotes/path_step.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';

/// UTC, so the clock is the same on a phone in any zone.
final DateTime _now = DateTime.utc(2026, 11, 24, 12);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

AskedService _project({bool open = true, int offers = 3}) => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p1', 'customerPhone': '', 'date': _ago(const Duration(days: 3)), 'isOpen': open,
      'status': open ? 'open' : 'closed', 'services': <String>['سباك'], 'applicationsCount': offers,
    });

ServiceApplication _offer({
  String status = 'pending',
  num price = 42000,
  int days = 0,
  String? startsOn = '2026-12-01',
  String? endsOn = '2026-12-31',
  num filedPrice = 0,
  String warranty = '',
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[],
  Map<String, dynamic> extra = const <String, dynamic>{},
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorName': 'سعيد الغامدي', 'status': status, 'price': price, 'durationDays': days,
      'message': 'رسالتي للعميل', 'date': _ago(const Duration(days: 2)), 'warranty': warranty,
      if (filedPrice > 0) 'filedPrice': filedPrice,
      if (startsOn != null) 'startsOn': startsOn,
      if (endsOn != null) 'endsOn': endsOn,
      'rounds': rounds,
      if (rounds.isNotEmpty) 'negotiation': 'countered',
      'changes': changes,
      ...extra,
    });

Map<String, dynamic> _round(String by, String kind, num price, Duration ago, {String note = '', int days = 0}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'durationDays': days, 'at': _ago(ago)};

Map<String, dynamic> _change(
  int ordinal,
  String kind,
  List<String> changed,
  Duration ago, {
  num? price,
  String? startsOn,
  String? endsOn,
  String? message,
  String? warranty,
}) =>
    <String, dynamic>{
      'ordinal': ordinal, 'kind': kind, 'changed': changed, 'price': price, 'startsOn': startsOn, 'endsOn': endsOn,
      'message': message, 'warranty': warranty, 'at': _ago(ago),
    };

List<OfferPathItem> _path(ServiceApplication q,
        {required bool customer,
        Widget? answers,
        Widget? visit,
        Widget? outcome,
        VoidCallback? onSetPrice,
        bool projectClosed = false,
        DateTime? now}) =>
    offerPathItems(q,
        viewerIsCustomer: customer,
        now: now ?? _now,
        others: 3,
        projectClosed: projectClosed,
        answers: answers,
        visit: visit,
        outcome: outcome,
        onSetPrice: onSetPrice);

List<String> _titles(List<OfferPathItem> items) => <String>[for (final OfferPathItem i in items) i.title];

Future<void> _pump(WidgetTester tester, Widget child, {double width = 360, double scale = 1.0}) async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, 5000 * 3);
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: SizedBox(width: width, child: child))),
      ),
    ),
  ));
  await tester.pump();
}

void main() {
  // A missed tap only WARNS by default: make it fatal so a tap that hits nothing fails the test.
  setUpAll(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDownAll(() => WidgetController.hitTestWarningShouldBeFatal = false);

  test('F38: THE CONTRACTOR\'S OFFER STANDS «بين عرضين», not «بين عرضان»; three and twelve as Arabic counts them; the customer reads none', () {
    String among(int others, {bool customer = false}) =>
        offerPathItems(_offer(), viewerIsCustomer: customer, now: _now, others: others).first.sub;
    expect(among(2), 'بين عرضين');
    expect(among(3), 'بين 3 عروض');
    expect(among(12), 'بين 12 عرضًا');
    expect(among(1), '', reason: 'alone, it stands among none');
    expect(among(3, customer: true), '');
    // The subject keeps its nominative («عرضان بانتظار قرارك»): only the form after «بين» changed.
    expect(offersCountLabel(2), 'عرضان');
  });

  group('THE ORDER: rounds and steps by their moment, ties by (kind, ordinal), the ordinals that skip', () {
    test('a step of the offer sits between the two rounds it happened between, on both sides', () {
      final ServiceApplication q = _offer(
        filedPrice: 42000,
        rounds: <Map<String, dynamic>>[
          _round('customer', 'counter', 40000, const Duration(hours: 10), note: 'أقل قليلًا'),
          _round('contractor', 'counter', 41000, const Duration(hours: 2)),
        ],
        changes: <Map<String, dynamic>>[
          _change(1, 'details', <String>['message'], const Duration(hours: 6), message: 'رسالة جديدة للعميل'),
        ],
      );
      for (final bool customer in <bool>[true, false]) {
        expect(_titles(_path(q, customer: customer)).map((String t) => t.split(' ').first).toList(),
            customer
                ? <String>['أرسل', 'اقترحتَ', 'عدّل', 'اقترح', 'قرارك']
                : <String>['أرسلتَ', 'اقترح', 'عدّلتَ', 'اقترحتَ', 'قرار'],
            reason: 'sent, the customer\'s price, the contractor\'s details step, the contractor\'s price, the decision');
      }
      expect(_path(q, customer: true).map((OfferPathItem i) => i.kind).toList(), <OfferPathKind>[
        OfferPathKind.sent, OfferPathKind.round, OfferPathKind.change, OfferPathKind.round, OfferPathKind.outcome,
      ]);
    });

    test('a later step sorts after a later round, whatever order the two lists arrive in', () {
      final ServiceApplication q = _offer(
        filedPrice: 42000,
        rounds: <Map<String, dynamic>>[_round('customer', 'counter', 40000, const Duration(hours: 10))],
        changes: <Map<String, dynamic>>[
          _change(2, 'details', <String>['warranty'], const Duration(hours: 1), warranty: 'سنتان'),
          _change(1, 'details', <String>['message'], const Duration(hours: 5), message: 'رسالة جديدة للعميل'),
        ],
      );
      // The wire's list is oldest first; a list that arrives otherwise is still drawn by the moment.
      expect(_path(q, customer: false).where((OfferPathItem i) => i.kind == OfferPathKind.change).map((OfferPathItem i) => i.ordinal).toList(),
          <int>[1, 2]);
    });

    test('THE ORDINALS SKIP (a void step spends its number): every step is drawn, keyed on its ordinal, never on 1..n', () {
      final ServiceApplication q = _offer(changes: <Map<String, dynamic>>[
        _change(2, 'details', <String>['message'], const Duration(hours: 9), message: 'الأولى للعميل'),
        _change(5, 'details', <String>['message'], const Duration(hours: 6), message: 'الثانية للعميل'),
        _change(9, 'details', <String>['message'], const Duration(hours: 3), message: 'الثالثة للعميل'),
      ]);
      final List<OfferPathItem> steps = _path(q, customer: true).where((OfferPathItem i) => i.kind == OfferPathKind.change).toList();
      expect(steps.map((OfferPathItem i) => i.ordinal).toList(), <int>[2, 5, 9]);
      expect(steps.map((OfferPathItem i) => i.message).toList(), <String>['الأولى للعميل', 'الثانية للعميل', 'الثالثة للعميل']);
    });

    test('APP-PATH-TIE: two things at the very same moment keep ONE order on every phone: a round, then a step of the offer, '
        'then the visit; two steps by ordinal', () {
      final String same = _ago(const Duration(hours: 4));
      final ServiceApplication q = _offer(
        filedPrice: 42000,
        rounds: <Map<String, dynamic>>[
          <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 40000, 'note': 'x', 'at': same},
        ],
        changes: <Map<String, dynamic>>[
          <String, dynamic>{..._change(7, 'details', <String>['warranty'], Duration.zero, warranty: 'سنة'), 'at': same},
          <String, dynamic>{..._change(4, 'details', <String>['message'], Duration.zero, message: 'رسالة جديدة للعميل'), 'at': same},
        ],
        extra: <String, dynamic>{'visitAt': same, 'visitStatus': 'confirmed', 'visitProposedByMe': true},
      );
      final List<OfferPathItem> steps = _path(q, customer: true, visit: const SizedBox());
      expect(steps.map((OfferPathItem i) => i.kind).toList(), <OfferPathKind>[
        OfferPathKind.sent, OfferPathKind.round, OfferPathKind.change, OfferPathKind.change, OfferPathKind.visit, OfferPathKind.outcome,
      ]);
      expect(steps.where((OfferPathItem i) => i.kind == OfferPathKind.change).map((OfferPathItem i) => i.ordinal).toList(),
          <int>[4, 7], reason: 'ordinal 4 before 7 although the list gave 7 first');
    });

    test('THE VISIT sits by ITS moment: one before a price-setting sits before it; one still ahead sits last (before what waits)',
        () {
      final ServiceApplication priced = _offer(
        price: 42000,
        changes: <Map<String, dynamic>>[
          _change(1, 'priced', <String>['price'], const Duration(hours: 3), price: 42000),
        ],
        extra: <String, dynamic>{
          'visitAt': _ago(const Duration(hours: 20)), 'visitStatus': 'confirmed', 'visitProposedByMe': true,
        },
      );
      expect(_path(priced, customer: false, visit: const SizedBox()).map((OfferPathItem i) => i.kind).toList(), <OfferPathKind>[
        OfferPathKind.sent, OfferPathKind.visit, OfferPathKind.change, OfferPathKind.outcome,
      ], reason: 'the visit happened before the price was set after it');
      final ServiceApplication ahead = _offer(
        filedPrice: 42000,
        rounds: <Map<String, dynamic>>[_round('customer', 'counter', 40000, const Duration(hours: 3))],
        changes: <Map<String, dynamic>>[_change(1, 'details', <String>['warranty'], const Duration(hours: 2), warranty: 'سنة')],
        extra: <String, dynamic>{
          'visitAt': _now.add(const Duration(days: 2)).toIso8601String(), 'visitStatus': 'proposed', 'visitProposedByMe': true,
        },
      );
      expect(_path(ahead, customer: false, visit: const SizedBox()).map((OfferPathItem i) => i.kind).toList(), <OfferPathKind>[
        OfferPathKind.sent, OfferPathKind.round, OfferPathKind.change, OfferPathKind.visit, OfferPathKind.outcome,
      ], reason: 'a visit still ahead is the last thing that happened');
      final ServiceApplication between = _offer(
        filedPrice: 42000,
        rounds: <Map<String, dynamic>>[
          _round('customer', 'counter', 40000, const Duration(hours: 10)),
          _round('contractor', 'counter', 41000, const Duration(hours: 2)),
        ],
        extra: <String, dynamic>{
          'visitAt': _ago(const Duration(hours: 6)), 'visitStatus': 'confirmed', 'visitProposedByMe': false,
        },
      );
      expect(_path(between, customer: true, visit: const SizedBox()).map((OfferPathItem i) => i.kind).toList(), <OfferPathKind>[
        OfferPathKind.sent, OfferPathKind.round, OfferPathKind.visit, OfferPathKind.round, OfferPathKind.outcome,
      ], reason: 'a visit that happened between the two prices sits between them');
    });
  });

  group('EVERY STEP\'S WORDS, to the customer and to the contractor', () {
    // (changed fields, step) -> the customer's title | the contractor's title. Written out here, not read from the code.
    final List<({String name, Map<String, dynamic> step, String customer, String contractor, String sub, String note})> cases =
        <({String name, Map<String, dynamic> step, String customer, String contractor, String sub, String note})>[
      (
        name: 'price and period',
        step: _change(1, 'priced', <String>['price', 'period'], const Duration(hours: 2),
            price: 42000, startsOn: '2026-12-01', endsOn: '2026-12-31'),
        customer: 'حدد المقاول السعر: 42,000 ريال · من 1 ديسمبر إلى 31 ديسمبر',
        contractor: 'حددتَ السعر: 42,000 ريال · من 1 ديسمبر إلى 31 ديسمبر',
        sub: '',
        note: '',
      ),
      (
        name: 'price alone',
        step: _change(1, 'priced', <String>['price'], const Duration(hours: 2), price: 42000),
        customer: 'حدد المقاول السعر: 42,000 ريال',
        contractor: 'حددتَ السعر: 42,000 ريال',
        sub: '',
        note: '',
      ),
      (
        name: 'period alone',
        step: _change(1, 'priced', <String>['period'], const Duration(hours: 2), startsOn: '2026-12-01', endsOn: '2026-12-31'),
        customer: 'حدد المقاول مدة التنفيذ · من 1 ديسمبر إلى 31 ديسمبر',
        contractor: 'حددتَ مدة التنفيذ · من 1 ديسمبر إلى 31 ديسمبر',
        sub: '',
        note: '',
      ),
      (
        name: 'the milestones alone',
        step: _change(1, 'priced', <String>['stages'], const Duration(hours: 2)),
        customer: 'حدد المقاول مبالغ عرضه',
        contractor: 'حددتَ مبالغ عرضك',
        sub: '',
        note: '',
      ),
      (
        name: 'the re-split',
        step: _change(1, 'resplit', <String>['stages', 'lines'], const Duration(hours: 2), price: 39000),
        customer: 'أعاد المقاول توزيع مبالغ عرضه على السعر المتفق عليه 39,000 ريال',
        contractor: 'أعدتَ توزيع مبالغ عرضك على السعر المتفق عليه 39,000 ريال',
        sub: '',
        note: '',
      ),
      (
        name: 'the message',
        step: _change(1, 'details', <String>['message'], const Duration(hours: 2), message: 'أنفذ بمواد من الدرجة الأولى'),
        customer: 'عدّل المقاول رسالة عرضه',
        contractor: 'عدّلتَ رسالة عرضك',
        sub: '',
        note: 'أنفذ بمواد من الدرجة الأولى',
      ),
      (
        name: 'the warranty changed',
        step: _change(1, 'details', <String>['warranty'], const Duration(hours: 2), warranty: 'سنتان على الأعمال'),
        customer: 'عدّل المقاول ضمان عرضه',
        contractor: 'عدّلتَ ضمان عرضك',
        sub: 'الضمان: سنتان على الأعمال',
        note: '',
      ),
      (
        name: 'the warranty cleared',
        step: _change(1, 'details', <String>['warranty'], const Duration(hours: 2), warranty: ''),
        customer: 'حذف المقاول ضمان عرضه',
        contractor: 'حذفتَ ضمان عرضك',
        sub: '',
        note: '',
      ),
      (
        name: 'the milestones\' names',
        step: _change(1, 'details', <String>['stage_titles'], const Duration(hours: 2)),
        customer: 'عدّل المقاول أسماء المراحل',
        contractor: 'عدّلتَ أسماء المراحل',
        sub: '',
        note: '',
      ),
      (
        name: 'the parts\' names',
        step: _change(1, 'details', <String>['line_labels'], const Duration(hours: 2)),
        customer: 'عدّل المقاول أسماء البنود',
        contractor: 'عدّلتَ أسماء البنود',
        sub: '',
        note: '',
      ),
      (
        name: 'several in one: the message and the warranty',
        step: _change(1, 'details', <String>['message', 'warranty'], const Duration(hours: 2),
            message: 'رسالة جديدة للعميل', warranty: 'سنة'),
        customer: 'عدّل المقاول تفاصيل عرضه',
        contractor: 'عدّلتَ تفاصيل عرضك',
        sub: 'الرسالة · الضمان',
        note: 'رسالة جديدة للعميل',
      ),
      (
        name: 'several in one: all four, listed in the order the sheet has them, with no start date and no count',
        step: _change(1, 'details', <String>['line_labels', 'stage_titles', 'warranty', 'message'], const Duration(hours: 2),
            message: 'رسالة جديدة للعميل', warranty: 'سنة'),
        customer: 'عدّل المقاول تفاصيل عرضه',
        contractor: 'عدّلتَ تفاصيل عرضك',
        sub: 'الرسالة · الضمان · أسماء المراحل · أسماء البنود',
        note: 'رسالة جديدة للعميل',
      ),
      (
        name: 'a step whose only field this build does not know (a start date left the sheet): still a step, listing nothing',
        step: _change(1, 'details', <String>['starts_on'], const Duration(hours: 2)),
        customer: 'عدّل المقاول تفاصيل عرضه',
        contractor: 'عدّلتَ تفاصيل عرضك',
        sub: '',
        note: '',
      ),
    ];
    for (final c in cases) {
      test(c.name, () {
        final ServiceApplication q = _offer(filedPrice: 42000, changes: <Map<String, dynamic>>[c.step]);
        for (final bool customer in <bool>[true, false]) {
          final OfferPathItem step = _path(q, customer: customer).singleWhere((OfferPathItem i) => i.kind == OfferPathKind.change);
          expect(step.title, customer ? c.customer : c.contractor);
          // The line under the title says what the step says and nothing else: the time is at the end of the title's row.
          expect(step.when, startsWith('منذ '), reason: 'the time is the title row\'s, not the line under it');
          expect(step.sub, c.sub);
          expect(step.message, c.note, reason: 'a message is in the step\'s bubble, and only a changed MESSAGE has one');
        }
      });
    }

    test('no step says a number of milestones (the 17 Nov rule), and none says a start date', () {
      final ServiceApplication q = _offer(filedPrice: 42000, changes: <Map<String, dynamic>>[
        _change(1, 'details', <String>['message', 'warranty', 'stage_titles', 'line_labels'], const Duration(hours: 2),
            message: 'رسالة جديدة للعميل', warranty: 'سنة'),
      ]);
      for (final bool customer in <bool>[true, false]) {
        final OfferPathItem step = _path(q, customer: customer).singleWhere((OfferPathItem i) => i.kind == OfferPathKind.change);
        expect(RegExp(r'\d').hasMatch('${step.title}${step.sub}'), isFalse);
        expect('${step.title} ${step.sub}', isNot(contains('البدء')));
      }
    });
  });

  group('WHAT THE OFFER WAS SENT WITH, and what still waits (APP-PATH-LEGACY-DAYS, APP-LEGACY-DURATION)', () {
    test('the sent step: priced and dated, priceless, periodless, both blank, and a length with no dates', () {
      String sent(ServiceApplication q, {bool customer = true}) => _path(q, customer: customer).first.title;
      expect(sent(_offer()), 'أرسل المقاول عرضه بـ 42,000 ريال · من 1 ديسمبر إلى 31 ديسمبر');
      expect(sent(_offer(), customer: false), 'أرسلتَ عرضك بـ 42,000 ريال · من 1 ديسمبر إلى 31 ديسمبر');
      expect(sent(_offer(price: 0, filedPrice: 0)), 'أرسل المقاول عرضه · السعر بعد المعاينة · من 1 ديسمبر إلى 31 ديسمبر');
      expect(sent(_offer(startsOn: null, endsOn: null)), 'أرسل المقاول عرضه بـ 42,000 ريال · المدة بعد المعاينة');
      expect(sent(_offer(price: 0, startsOn: null, endsOn: null), customer: false),
          'أرسلتَ عرضك · السعر بعد المعاينة · المدة بعد المعاينة');
      // CO38/OD13: an offer filed before the period has a length and no dates: its days, NOT «المدة بعد المعاينة».
      expect(sent(_offer(days: 21, startsOn: null, endsOn: null)), 'أرسل المقاول عرضه بـ 42,000 ريال · 21 يومًا');
    });

    test('an offer sent priceless and priced LATER still says «السعر بعد المعاينة» in its first step; the step that set it follows, '
        'and nothing waits any more', () {
      final ServiceApplication q = _offer(
        price: 45000,
        filedPrice: 45000,
        changes: <Map<String, dynamic>>[_change(1, 'priced', <String>['price'], const Duration(hours: 5), price: 45000)],
      );
      final List<OfferPathItem> steps = _path(q, customer: true);
      expect(steps.first.title, 'أرسل المقاول عرضه · السعر بعد المعاينة · من 1 ديسمبر إلى 31 ديسمبر');
      expect(steps[1].title, 'حدد المقاول السعر: 45,000 ريال');
      expect(steps.map((OfferPathItem i) => i.kind), isNot(contains(OfferPathKind.pending)));
    });

    test('an offer sent periodless and given its period LATER says «المدة بعد المعاينة» in its first step, and the step that set it '
        'follows', () {
      final ServiceApplication q = _offer(
        filedPrice: 42000,
        changes: <Map<String, dynamic>>[
          _change(1, 'priced', <String>['period'], const Duration(hours: 5), startsOn: '2026-12-01', endsOn: '2026-12-31'),
        ],
      );
      final List<OfferPathItem> steps = _path(q, customer: false);
      expect(steps.first.title, 'أرسلتَ عرضك بـ 42,000 ريال · المدة بعد المعاينة');
      expect(steps[1].title, 'حددتَ مدة التنفيذ · من 1 ديسمبر إلى 31 ديسمبر');
    });

    test('the sent step says among how many offers it stands to the contractor only', () {
      expect(_path(_offer(), customer: false).first.sub, endsWith('بين 3 عروض'));
      expect(_path(_offer(), customer: true).first.sub, isNot(contains('بين')));
    });

    test('the pseudo-step for each blank, to each side: its words, the button only for the contractor and only when wired', () {
      const Map<String, ({String title, String customerSub})> blanks = <String, ({String title, String customerSub})>{
        'price': (title: 'السعر بعد المعاينة', customerSub: 'بانتظار تحديد السعر'),
        'period': (title: 'المدة بعد المعاينة', customerSub: 'بانتظار تحديد المدة'),
        'both': (title: 'السعر والمدة بعد المعاينة', customerSub: 'بانتظار تحديد السعر والمدة'),
      };
      final Map<String, ServiceApplication> offers = <String, ServiceApplication>{
        'price': _offer(price: 0),
        'period': _offer(startsOn: null, endsOn: null),
        'both': _offer(price: 0, startsOn: null, endsOn: null),
      };
      int presses = 0;
      for (final String k in blanks.keys) {
        final OfferPathItem customer = _path(offers[k]!, customer: true, onSetPrice: () => presses++)
            .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.pending);
        expect(<String>[customer.title, customer.sub], <String>[blanks[k]!.title, blanks[k]!.customerSub]);
        expect(customer.child, isNull, reason: 'the customer has no button: «بانتظار تحديد السعر» only');
        expect(customer.now, isFalse);
        final OfferPathItem mine = _path(offers[k]!, customer: false, onSetPrice: () => presses++)
            .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.pending);
        expect(mine.title, blanks[k]!.title);
        expect(mine.child, isNotNull, reason: 'the contractor\'s pseudo-step holds «حدد السعر»');
        expect(mine.now, isTrue);
        final OfferPathItem unwired = _path(offers[k]!, customer: false)
            .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.pending);
        expect(unwired.child, isNull, reason: 'no callback, no button (a locked offer, or the sheet is not wired)');
      }
    });

    test('the pseudo-step comes before the outcome and only while the offer can still be decided', () {
      final ServiceApplication open = _offer(price: 0);
      final List<OfferPathItem> steps = _path(open, customer: false);
      expect(steps.map((OfferPathItem i) => i.kind).toList(),
          <OfferPathKind>[OfferPathKind.sent, OfferPathKind.pending, OfferPathKind.outcome]);
      for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
        expect(_path(_offer(price: 0, status: status), customer: false).map((OfferPathItem i) => i.kind),
            isNot(contains(OfferPathKind.pending)), reason: '$status: nothing waits for a price now');
      }
    });

    test('a LENGTH with no dates is not blank: no pseudo-step; priced but with neither dates nor days, it is', () {
      final ServiceApplication lengthOnly = _offer(days: 21, startsOn: null, endsOn: null);
      expect(_path(lengthOnly, customer: false).map((OfferPathItem i) => i.kind),
          isNot(contains(OfferPathKind.pending)));
      expect(_path(_offer(startsOn: null, endsOn: null), customer: false).map((OfferPathItem i) => i.kind),
          contains(OfferPathKind.pending));
    });

    test('APP-PATH-LEGACY-DAYS: a round that carries days keeps its days in its sentence', () {
      final ServiceApplication q = _offer(
        filedPrice: 42000,
        rounds: <Map<String, dynamic>>[
          _round('customer', 'counter', 40000, const Duration(hours: 5), note: 'أقل', days: 30),
          _round('contractor', 'counter', 41000, const Duration(hours: 2), days: 45),
        ],
      );
      expect(_titles(_path(q, customer: true)).sublist(1, 3), <String>['اقترحتَ 40,000 ريال · 30 يومًا', 'اقترح المقاول 41,000 ريال · 45 يومًا']);
      expect(_titles(_path(q, customer: false)).sublist(1, 3), <String>['اقترح العميل 40,000 ريال · 30 يومًا', 'اقترحتَ 41,000 ريال · 45 يومًا']);
    });
  });

  group('THE VISIT\'S STEP: an expired proposal, and a visit a closing ended (APP-PATH-VISIT-ENDED)', () {
    ServiceApplication visit(String status, DateTime at, {String offer = 'pending', bool byMe = true}) => _offer(
          status: offer,
          extra: <String, dynamic>{'visitAt': at.toIso8601String(), 'visitStatus': status, 'visitProposedByMe': byMe},
        );

    test('a proposal whose day has gone reads «انتهى الموعد المقترح» with the way to propose another; one still ahead does not', () {
      final OfferPathItem gone = _path(visit('proposed', _now.subtract(const Duration(days: 1))), customer: false, visit: const SizedBox())
          .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit);
      expect(gone.title, 'انتهى الموعد المقترح');
      expect(gone.sub, '23 نوفمبر — اقترح موعدًا آخر');
      expect(gone.now, isFalse, reason: 'nobody is asked to answer a proposal that cannot be kept');
      expect(gone.child, isNotNull, reason: 'the card, which proposes another, stays in the step');
      final OfferPathItem ahead = _path(visit('proposed', _now.add(const Duration(days: 1))), customer: false, visit: const SizedBox())
          .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit);
      expect(ahead.title, 'اقترحت زيارة الموقع');
      // A CONFIRMED visit in the past is a visit that happened, not an expired proposal.
      expect(
          _path(visit('confirmed', _now.subtract(const Duration(days: 1))), customer: true, visit: const SizedBox())
              .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit)
              .title,
          'زيارة الموقع مؤكدة');
    });

    test('a visit a closing ended (status none, its moment kept) reads «أُلغيت المعاينة» on a closed offer or a closed project, '
        'on both sides, with no card', () {
      final DateTime at = _now.add(const Duration(days: 2));
      for (final bool customer in <bool>[true, false]) {
        for (final String offer in <String>['rejected', 'withdrawn']) {
          final OfferPathItem ended = _path(visit('none', at, offer: offer), customer: customer)
              .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit);
          expect(<String>[ended.title, ended.sub], <String>['أُلغيت المعاينة', '26 نوفمبر'], reason: '$offer, customer: $customer');
          expect(ended.child, isNull);
        }
        final OfferPathItem projectClosed = _path(visit('none', at), customer: customer, projectClosed: true, visit: const SizedBox())
            .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit);
        expect(projectClosed.title, 'أُلغيت المعاينة', reason: 'the project closed with the offer still pending');
        expect(projectClosed.child, isNull, reason: 'its card is not drawn: nothing is proposed after a closing');
      }
    });

    test('CONTROLS: no visit step for an offer that never had one, for a pending offer on an open project, or when the card is drawn',
        () {
      expect(_path(_offer(), customer: false).map((OfferPathItem i) => i.kind), isNot(contains(OfferPathKind.visit)));
      expect(_path(visit('none', _now.add(const Duration(days: 2))), customer: false).map((OfferPathItem i) => i.kind),
          isNot(contains(OfferPathKind.visit)), reason: 'status none with a moment is a closing\'s mark only once the offer or the project is closed');
      // With a card the step is the card's, as it has always been (a contractor with nothing proposed still gets the invitation).
      final OfferPathItem invite = _path(_offer(), customer: false, visit: const SizedBox())
          .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit);
      expect(invite.title, 'زيارة الموقع');
      expect(invite.sub, 'اقترح موعدًا لترى الموقع قبل التنفيذ');
    });
  });

  group('THE VISIT\'S CARD in an expired proposal (plan 5.4)', () {
    ServiceApplication proposal(DateTime at, {required bool byMe}) => _offer(
          extra: <String, dynamic>{'visitAt': at.toIso8601String(), 'visitStatus': 'proposed', 'visitProposedByMe': byMe},
        );
    Future<void> card(WidgetTester tester, ServiceApplication q) => _pump(
          tester,
          SiteVisitCard(application: q, myPhone: '', onPropose: (DateTime _) {}, onRespond: (bool _) {}, now: _now),
        );

    testWidgets('a proposal still ahead asks the other side «يناسبني / لا يناسبني»; once its day has gone nobody is asked and '
        'either side may propose another', (WidgetTester tester) async {
      await card(tester, proposal(_now.add(const Duration(days: 1)), byMe: false));
      expect(find.text('يناسبني'), findsOneWidget, reason: 'CONTROL: ahead, the other side answers');
      expect(find.text('اقترح موعدًا آخر'), findsNothing);
      for (final bool byMe in <bool>[false, true]) {
        await card(tester, proposal(_now.subtract(const Duration(hours: 2)), byMe: byMe));
        expect(find.text('يناسبني'), findsNothing, reason: 'a day that has gone cannot be confirmed (byMe: $byMe)');
        expect(find.text('لا يناسبني'), findsNothing);
        expect(find.text('اقترح موعدًا آخر'), findsOneWidget);
        expect(find.text('انتهى الموعد المقترح. اقترح موعدًا آخر.'), findsOneWidget);
      }
    });
  });

  group('«سعر جديد» FROM THE START, and the widgets in the step they answer', () {
    test('the decision step holds no door on a pending offer, either side\'s (the contractor\'s «سعر جديد» is at the top of his path: the owner, '
        '8 Dec 2026, «new price too should be beside new date the button»); the contractor\'s accepted offer keeps its commission note there', () {
      const Widget note = SizedBox(key: ValueKey<String>('theNote'));
      final OfferPathItem decision = _path(_offer(), customer: false, outcome: note).last;
      expect(decision.kind, OfferPathKind.outcome);
      expect(decision.child, isNull);
      expect(_path(_offer(), customer: true, outcome: note).last.child, isNull);
      expect(_path(_offer(status: 'approved'), customer: false, outcome: note).last.child, same(note), reason: 'CONTROL: the step still holds what is its own');
    });

    test('the answers sit in the LAST round when the other side\'s price waits on the viewer, and only then', () {
      const Widget answers = SizedBox(key: ValueKey<String>('theAnswers'));
      final ServiceApplication theirs = _offer(
        filedPrice: 42000,
        rounds: <Map<String, dynamic>>[
          _round('contractor', 'counter', 41500, const Duration(hours: 9)),
          _round('customer', 'counter', 40000, const Duration(hours: 5), note: 'أقل'),
        ],
        changes: <Map<String, dynamic>>[_change(1, 'details', <String>['warranty'], const Duration(hours: 1), warranty: 'سنة')],
      );
      final List<OfferPathItem> mine = _path(theirs, customer: false, answers: answers);
      expect(mine.where((OfferPathItem i) => i.child == answers).map((OfferPathItem i) => i.kind).toList(), <OfferPathKind>[OfferPathKind.round],
          reason: 'in the round that waits, though a later step of the offer follows it');
      expect(mine.singleWhere((OfferPathItem i) => i.child == answers).tag, 'بانتظار ردك');
      expect(mine.singleWhere((OfferPathItem i) => i.child == answers).now, isTrue);
      // The customer's own price waits on the contractor: nothing for the customer to answer.
      expect(_path(theirs, customer: true, answers: answers).where((OfferPathItem i) => i.child == answers), isEmpty);
      expect(offerAnswersWait(theirs, viewerIsCustomer: false), isTrue);
      expect(offerAnswersWait(theirs, viewerIsCustomer: true), isFalse);
    });
  });

  group('THE PAGES draw it: the contractor\'s sections and the customer\'s card', () {
    Future<void> pumpJourney(WidgetTester tester, ServiceApplication q,
        {VoidCallback? onSetPrice, VoidCallback? onUpdateDetails, Widget? newPrice, double width = 360, double scale = 1.0}) =>
        _pump(
          tester,
          QuoteJourney(
            application: q,
            project: _project(),
            myPhone: '',
            now: _now,
            onSetPrice: onSetPrice,
            onUpdateDetails: onUpdateDetails,
            newPrice: newPrice,
          ),
          width: width,
          scale: scale,
        );

    testWidgets('NO «العرض كما أرسلته» any more (the owner, 7 Dec 2026: the price as sent is the path\'s first step): «تفاصيل عرضك» holds '
        'the offer as it stands now, its price and how it is priced first, and «تحديث التفاصيل»', (WidgetTester tester) async {
      int updates = 0;
      await pumpJourney(
        tester,
        _offer(
          filedPrice: 42000,
          warranty: 'سنة كاملة',
          extra: <String, dynamic>{
            'priceMode': 'total',
            'priceLines': <Map<String, dynamic>>[
              <String, dynamic>{'label': 'المصنعية', 'amount': 22000},
              <String, dynamic>{'label': 'المواد', 'amount': 20000},
            ],
          },
        ),
        onUpdateDetails: () => updates++,
      );
      expect(find.byKey(const ValueKey<String>('quoteJourneySent')), findsNothing);
      expect(find.text('العرض كما أرسلته'), findsNothing);
      final Finder details = find.byKey(const ValueKey<String>('quoteJourneyDetails'));
      for (final String k in <String>['quoteOfferPrice', 'quoteOfferMode', 'quoteSentPeriod', 'quoteSentWarranty', 'quoteBreakdown']) {
        expect(find.descendant(of: details, matching: find.byKey(ValueKey<String>(k))), findsOneWidget, reason: k);
      }
      expect(find.byKey(const ValueKey<String>('quoteOfferUpdated')), findsNothing, reason: 'nothing moved the price: no banner');
      expect(find.descendant(of: details, matching: find.text('من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا')), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('quoteUpdateDetails')));
      expect(updates, 1);
    });

    testWidgets('a visit the project\'s closing ended reads «أُلغيت المعاينة» on the contractor\'s page, and on the customer\'s card '
        'only when the project is told closed', (WidgetTester tester) async {
      final ServiceApplication q = _offer(extra: <String, dynamic>{
        'visitAt': _now.add(const Duration(days: 2)).toIso8601String(), 'visitStatus': 'none',
      });
      Future<void> journey(bool open) => _pump(
          tester, QuoteJourney(application: q, project: _project(open: open), myPhone: '', now: _now));
      await journey(false);
      expect(find.text('أُلغيت المعاينة'), findsOneWidget);
      await journey(true);
      expect(find.text('أُلغيت المعاينة'), findsNothing, reason: 'CONTROL: on an open project a visit with no status is not ended');
      await _pump(tester, NegotiationThread(application: q, viewerIsCustomer: true, projectClosed: true, now: _now));
      expect(find.text('أُلغيت المعاينة'), findsOneWidget);
      await _pump(tester, NegotiationThread(application: q, viewerIsCustomer: true, now: _now));
      expect(find.text('أُلغيت المعاينة'), findsNothing);
    });

    testWidgets('no «تحديث التفاصيل» without its callback', (WidgetTester tester) async {
      await pumpJourney(tester, _offer());
      expect(find.byKey(const ValueKey<String>('quoteUpdateDetails')), findsNothing);
      expect(find.byKey(const ValueKey<String>('quoteJourneyDetails')), findsOneWidget, reason: 'CONTROL: the section is there');
    });

    testWidgets('an offer sent with no price says so in «تفاصيل عرضك», and the contractor\'s pseudo-step holds «حدد السعر»',
        (WidgetTester tester) async {
      int presses = 0;
      await pumpJourney(tester, _offer(price: 0, startsOn: null, endsOn: null), onSetPrice: () => presses++);
      expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteOfferPrice')), matching: find.text('بعد المعاينة')), findsOneWidget);
      expect(find.text('السعر والمدة بعد المعاينة'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('offerPathSetPrice')));
      expect(presses, 1);
      expect(find.text('حدد السعر'), findsOneWidget);
    });

    testWidgets('APP-LEGACY-DURATION: an offer with a length and no dates says «المدة: 21 يومًا», and its contractor may give it '
        'dates with «حدد مواعيد التنفيذ»; nobody else is offered that', (WidgetTester tester) async {
      int presses = 0;
      final ServiceApplication q = _offer(days: 21, startsOn: null, endsOn: null);
      await pumpJourney(tester, q, onSetPrice: () => presses++);
      expect(find.text('المدة: 21 يومًا'), findsOneWidget);
      expect(find.text('المدة بعد المعاينة'), findsNothing, reason: 'a length is not «after the visit»');
      await tester.tap(find.byKey(const ValueKey<String>('quoteSetDates')));
      expect(presses, 1);
      await pumpJourney(tester, q);
      expect(find.byKey(const ValueKey<String>('quoteSetDates')), findsNothing, reason: 'no callback, no button');
      expect(find.text('المدة: 21 يومًا'), findsOneWidget);
      // The customer's card says the same days in its first step and has no door to set dates.
      await _pump(tester, NegotiationThread(application: q, viewerIsCustomer: true, now: _now));
      expect(find.textContaining('21 يومًا'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('quoteSetDates')), findsNothing);
    });

    testWidgets('«سعر جديد» is drawn from the start (a priced offer with no round), at the top of the path above its first step and in no '
        'step (the owner, 8 Dec 2026), and opens through its callback', (WidgetTester tester) async {
      int taps = 0;
      await pumpJourney(
        tester,
        _offer(),
        newPrice: ElevatedButton(key: const ValueKey<String>('theNewPrice'), onPressed: () => taps++, child: const Text('سعر جديد')),
      );
      final Finder door = find.byKey(const ValueKey<String>('theNewPrice'));
      expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteJourneyTopDoors')), matching: door), findsOneWidget);
      expect(find.descendant(of: find.byKey(const ValueKey<String>('quoteStep1')), matching: door), findsNothing, reason: 'not in «قرار العميل»');
      expect(tester.getRect(door).bottom, lessThan(tester.getTopLeft(find.byKey(const ValueKey<String>('quoteStep0'))).dy));
      await tester.tap(find.byKey(const ValueKey<String>('theNewPrice')));
      expect(taps, 1);
    });

    testWidgets('the customer\'s card draws the same steps in its own keys, with the pseudo-step «بانتظار تحديد السعر» and no button',
        (WidgetTester tester) async {
      final ServiceApplication q = _offer(
        price: 0,
        extra: <String, dynamic>{'warranty': ''},
        changes: <Map<String, dynamic>>[_change(1, 'details', <String>['message'], const Duration(hours: 3), message: 'سأحدد السعر بعد المعاينة')],
      );
      await _pump(tester, NegotiationThread(application: q, viewerIsCustomer: true, now: _now));
      expect(find.byKey(const ValueKey<String>('talkMove1')), findsOneWidget, reason: 'the step of the offer takes the next place');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('talkNote1')), matching: find.text('سأحدد السعر بعد المعاينة')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('offerPathPending')), findsOneWidget);
      expect(find.text('بانتظار تحديد السعر'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('offerPathSetPrice')), findsNothing);
    });

    testWidgets('DISCLOSURE (the customer reading): the contractor\'s bubble names the contractor and draws their photograph; no step\'s words carry a number',
        (WidgetTester tester) async {
      final ServiceApplication q = _offer(
        filedPrice: 42000,
        extra: <String, dynamic>{'contractorImageUrl': 'https://img.invalid/contractor.jpg', 'contractorPhone': '+966552160050'},
        changes: <Map<String, dynamic>>[
          _change(1, 'details', <String>['message'], const Duration(hours: 3), message: 'رسالة جديدة للعميل'),
          _change(2, 'priced', <String>['price'], const Duration(hours: 2), price: 42000),
        ],
      );
      await _pump(tester, NegotiationThread(application: q, viewerIsCustomer: true, now: _now));
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkWriter1'))).data, '\u2068سعيد الغامدي\u2069', reason: 'the contractor\'s name, isolated');
      expect(tester.widgetList<RemoteAvatar>(find.byType(RemoteAvatar)).map((RemoteAvatar a) => a.url).toList(),
          <String>['https://img.invalid/contractor.jpg'], reason: 'one bubble: one picture, the contractor\'s own');
      for (final PathStep s in tester.widgetList<PathStep>(find.byType(PathStep))) {
        expect('${s.title} ${s.sub} ${s.when} ${s.message}', isNot(contains('966')), reason: 'the contractor\'s phone is nowhere on the path');
      }
    });
  });

  group('THE LONGEST WORDING FITS (LY16): at 320 and 360 wide, at text 1.0 and 1.3', () {
    ServiceApplication longest() => _offer(
          price: 0,
          startsOn: null,
          endsOn: null,
          warranty: 'ضمان طويل يشمل الأعمال والمواد لمدة سنتين كاملتين من تاريخ التسليم',
          changes: <Map<String, dynamic>>[
            _change(1, 'priced', <String>['price', 'period'], const Duration(days: 3),
                price: 7250000, startsOn: '2027-09-28', endsOn: '2028-12-28'),
            _change(2, 'details', <String>['message', 'warranty', 'stage_titles', 'line_labels'], const Duration(hours: 5),
                message: 'م' * 280, warranty: 'ضمان طويل يشمل الأعمال والمواد لمدة سنتين كاملتين'),
            _change(3, 'resplit', <String>['stages', 'lines'], const Duration(hours: 1), price: 7250000),
          ],
          extra: <String, dynamic>{'durationDays': 0},
        );

    for (final double width in <double>[320, 360]) {
      for (final double scale in <double>[1.0, 1.3]) {
        for (final bool customer in <bool>[true, false]) {
          // One test per size and per page: Flutter reports an overflow once per render object.
          testWidgets('${customer ? 'the customer\'s card' : 'the contractor\'s page'}, width $width, text ×$scale',
              (WidgetTester tester) async {
            final Widget page = customer
                ? NegotiationThread(application: longest(), viewerIsCustomer: true, now: _now)
                : QuoteJourney(
                    application: longest(),
                    project: _project(),
                    myPhone: '',
                    now: _now,
                    onSetPrice: () {},
                    onUpdateDetails: () {},
                    newPrice: const SizedBox(),
                  );
            await _pump(tester, page, width: width, scale: scale);
            expect(tester.takeException(), isNull);
            final Rect box = tester.getRect(find.byType(customer ? NegotiationThread : QuoteJourney));
            int checked = 0;
            for (final RenderParagraph p in tester.renderObjectList<RenderParagraph>(find.byType(RichText))) {
              final Rect r = MatrixUtils.transformRect(p.getTransformTo(null), Offset.zero & p.size);
              final String what = p.text.toPlainText();
              expect(<bool>[r.left >= box.left - 0.5, r.right <= box.right + 0.5], <bool>[true, true],
                  reason: '«${what.length > 16 ? what.substring(0, 16) : what}» inside the page');
              checked++;
            }
            expect(checked, greaterThan(8), reason: 'CONTROL: the steps\' texts were measured');
          });
        }
      }
    }
  });
}
