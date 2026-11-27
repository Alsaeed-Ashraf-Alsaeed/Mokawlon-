// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي»'s card does not ask for an answer nobody can give (offrw B6b; B2c's review B, L-2 and 4b's reviewer A). Over a project that is closed
// (the chip is «مغلق»: pending offer, project no longer open) the price line and the schedule line drop «بانتظار ردك» and the amber, and keep
// the rest of what they say; over an open project («نشط») they say it as before. The offer's own page did this since B2c; this card did not, so
// «بانتظار ردك» sat on an amber card whose offer could not be answered. Every word expected is written out here, never read from the page's code.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/widgets/quotes/offer_updates.dart' show OfferUpdate, OfferUpdateTone, offerUpdatesFor;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';

/// The amber a move owed by the contractor is drawn in, written out.
const Color _amber = Color(0xFFB07A05);

String _project(String n) => '01a0c1d2-0000-7000-8000-0000000000$n';

/// A round as D19's `thread` carries it: by role, never by account.
Map<String, dynamic> _round(int ordinal, String by, String kind, {num price = 0, int days = 0}) => <String, dynamic>{
      'ordinal': ordinal, 'byRole': by, 'kind': kind, 'price': price, 'durationDays': days, 'note': '',
      'at': '2026-11-18T0$ordinal:00:00.000Z',
    };

/// A row of the schedule talk as every reader of an offer sends it (0514): by role, days as `YYYY-MM-DD`.
Map<String, dynamic> _sched(int ordinal, String kind, String by, {String? start, String? end}) => <String, dynamic>{
      'ordinal': ordinal, 'kind': kind, 'by': by, 'startsOn': start, 'endsOn': end, 'wasStartsOn': null, 'wasEndsOn': null, 'shiftDays': null,
      'stageDates': null, 'note': kind == 'proposed' ? 'سبب' : '', 'at': '2026-11-2${ordinal % 10}T08:00:00.000Z',
    };

/// One offer as D19 answers it, then mapped as the API client maps it.
PageRow _offer(String n,
    {String status = 'pending',
    String negotiation = 'none',
    List<Map<String, dynamic>> thread = const <Map<String, dynamic>>[],
    String? visitAt,
    String visitStatus = 'none',
    bool proposedByMe = false,
    List<Map<String, dynamic>> schedule = const <Map<String, dynamic>>[],
    num price = 50000,
    String? chip}) {
  final Map<String, dynamic> wire = <String, dynamic>{
    'id': 'q$n', 'requestId': _project(n), 'message': 'عرض', 'price': price, 'durationDays': 30, 'validDays': 0,
    'materials': 'unspecified', 'vat': 'unspecified', 'vatRate': 0, 'status': status, 'negotiation': negotiation,
    'rounds': thread.length, 'visit': <String, dynamic>{'at': visitAt, 'status': visitStatus, 'proposedByMe': proposedByMe},
    'filedAt': '2026-11-1${n.substring(1)}T08:00:00.000Z', 'decidedAt': null, 'lostToHire': false,
    'proposedStages': const <dynamic>[], 'costLabour': 0, 'costMaterials': 0, 'costEquipment': 0, 'costOther': 0,
    'contractor': <String, dynamic>{'id': 'c', 'name': 'مقاول', 'slug': 's', 'imageUrl': ''},
    'request': <String, dynamic>{'id': _project(n), 'slug': 'p', 'details': 'مشروع $n', 'status': chip == 'closed' ? 'closed' : 'open', 'cityId': null},
    'chip': chip ?? (status == 'pending' ? 'open' : 'notAccepted'), 'thread': thread, 'schedule': schedule,
  };
  return PageRow(id: 'q$n', data: offerJsonFromApi(wire, PlaceNames.fromJson(const <String, dynamic>{}), contractorPhone: _me));
}

class _Quotes implements ContractorQuotes {
  _Quotes(this.rows);
  final List<PageRow> rows;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      OffersPage(rows, exhausted: true);
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
}

class _Contractor extends UsersCubit {
  _Contractor(_Quotes quotes) : super() {
    contractorQuotes = quotes;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _me;
}

Future<void> _open(WidgetTester tester, List<PageRow> rows, {Size size = const Size(412, 915), double scale = 1}) async {
  const double ratio = 2.625;
  tester.view
    ..physicalSize = Size(size.width * ratio, size.height * ratio)
    ..devicePixelRatio = ratio;
  addTearDown(tester.view.reset);
  final _Contractor users = _Contractor(_Quotes(rows));
  addTearDown(users.close);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
      child: MaterialApp(home: BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage())),
    ),
  ));
  for (int i = 0; i < 20; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _update(String n, String what) => find.byKey(ValueKey<String>('offerUpdate:api:${_project(n)}:$what'));
Finder _tag(String n, String what) => find.byKey(ValueKey<String>('offerUpdateTag:api:${_project(n)}:$what'));
Finder _pill(String n) => find.byKey(ValueKey<String>('offerStatus:api:${_project(n)}'));

/// Every word drawn inside [f], in order.
List<String> _words(WidgetTester tester, Finder f) =>
    tester.widgetList<Text>(find.descendant(of: f, matching: find.byType(Text))).map((Text t) => t.data ?? '').toList();

/// The card's border around the pill of [n]: its colour and width.
(Color, double) _border(WidgetTester tester, String n) {
  for (final Container box in tester.widgetList<Container>(find.ancestor(of: _pill(n), matching: find.byType(Container)))) {
    final Decoration? d = box.decoration;
    if (d is BoxDecoration && d.border is Border) return ((d.border! as Border).top.color, (d.border! as Border).top.width);
  }
  throw StateError('no card around the pill of $n');
}


void main() {
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
  });
  tearDown(() => terms.quoteNow = wasNow);

  final Map<String, List<Map<String, dynamic>>> customerCounter = <String, List<Map<String, dynamic>>>{
    'thread': <Map<String, dynamic>>[_round(1, 'customer', 'counter', price: 45000)],
  };
  final List<Map<String, dynamic>> customerProposes = <Map<String, dynamic>>[_sched(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25')];
  final List<Map<String, dynamic>> contractorProposes = <Map<String, dynamic>>[_sched(1, 'proposed', 'contractor', start: '2026-12-08', end: '2026-12-28')];

  group('the page: the price line', () {
    testWidgets('OPEN project: «بانتظار ردك» and the amber card (the control)', (WidgetTester tester) async {
      await _open(tester, <PageRow>[_offer('01', negotiation: 'countered', thread: customerCounter['thread']!)]);
      expect(_words(tester, _update('01', 'negotiation')), <String>['العميل اقترح سعرًا جديدًا', '45,000 ريال بدل 50,000 ريال', 'بانتظار ردك']);
      expect(_border(tester, '01'), (_amber, 1.4));
    });

    testWidgets('CLOSED project: the same line without «بانتظار ردك», and the card is not amber', (WidgetTester tester) async {
      await _open(tester, <PageRow>[_offer('01', negotiation: 'countered', thread: customerCounter['thread']!, chip: 'closed')]);
      expect(_update('01', 'negotiation'), findsOneWidget, reason: 'the rest of the line stays');
      expect(_words(tester, _update('01', 'negotiation')), <String>['العميل اقترح سعرًا جديدًا', '45,000 ريال بدل 50,000 ريال']);
      expect(_tag('01', 'negotiation'), findsNothing);
      expect(find.text('بانتظار ردك'), findsNothing, reason: 'nowhere on the card');
      expect(_border(tester, '01').$1, isNot(_amber));
      expect(_border(tester, '01').$2, 1.0, reason: 'a plain border, not the owed one');
    });

    testWidgets('CLOSED project, the contractor\'s OWN counter: it still says it waits on the customer (that is not an answer asked of him)', (WidgetTester tester) async {
      await _open(tester, <PageRow>[
        _offer('01', negotiation: 'countered', price: 48000, chip: 'closed', thread: <Map<String, dynamic>>[
          _round(1, 'customer', 'counter', price: 45000), _round(2, 'contractor', 'counter', price: 48000),
        ]),
      ]);
      expect(_words(tester, _update('01', 'negotiation')), <String>['اقترحت سعرًا جديدًا', '48,000 ريال', 'بانتظار رد العميل']);
    });
  });

  group('the page: the schedule line', () {
    testWidgets('OPEN project: «بانتظار ردك» and the amber card (the control)', (WidgetTester tester) async {
      await _open(tester, <PageRow>[_offer('01', schedule: customerProposes)]);
      expect(_words(tester, _update('01', 'schedule')), <String>['العميل اقترح موعدًا جديدًا', 'من 5 ديسمبر إلى 25 ديسمبر', 'بانتظار ردك']);
      expect(_border(tester, '01'), (_amber, 1.4));
    });

    testWidgets('CLOSED project: the same line without «بانتظار ردك», and the card is not amber', (WidgetTester tester) async {
      await _open(tester, <PageRow>[_offer('01', schedule: customerProposes, chip: 'closed')]);
      expect(_words(tester, _update('01', 'schedule')), <String>['العميل اقترح موعدًا جديدًا', 'من 5 ديسمبر إلى 25 ديسمبر']);
      expect(_tag('01', 'schedule'), findsNothing);
      expect(find.text('بانتظار ردك'), findsNothing);
      expect(_border(tester, '01').$1, isNot(_amber));
    });

    testWidgets('CLOSED project, the contractor\'s OWN proposal: it still says it waits on the customer', (WidgetTester tester) async {
      await _open(tester, <PageRow>[_offer('01', schedule: contractorProposes, chip: 'closed')]);
      expect(_words(tester, _update('01', 'schedule')), <String>['اقترحت موعدًا جديدًا', 'من 8 ديسمبر إلى 28 ديسمبر', 'بانتظار رد العميل']);
    });
  });

  testWidgets('all three lines over a closed project, with a visit the customer asked for: the price, the schedule and (since offrw B7, 0521: the server refuses a confirmation there) the visit lose «بانتظار ردك»',
      (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', negotiation: 'countered', thread: customerCounter['thread']!, schedule: customerProposes, chip: 'closed',
          visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'proposed', proposedByMe: false),
    ]);
    expect(_tag('01', 'negotiation'), findsNothing);
    expect(_tag('01', 'schedule'), findsNothing);
    expect(_tag('01', 'visit'), findsNothing, reason: 'the visit line asks nothing of him either: a confirmation is refused over a closed project (project_open)');
  });

  // offrw B7 review B, MEDIUM-3: the visit line has its OWN lock. The server takes a visit on a pending offer of an OPEN project and on the HIRED offer of a project under way, so a hired
  // offer («مقبول - جارٍ», never «نشط») keeps «بانتظار ردك» and the amber; a finished project's («مقبول - مكتمل») does not.
  testWidgets('B7 MEDIUM-3: a HIRED offer on a project UNDER WAY keeps «بانتظار ردك» on its visit line and the amber card; once the project is finished it does not',
      (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', status: 'approved', chip: 'accepted', visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'proposed', proposedByMe: false),
    ]);
    expect(_words(tester, _tag('01', 'visit')), <String>['بانتظار ردك'], reason: 'a visit proposed to him over a hired offer under way: the card says it waits on him');
    expect(_border(tester, '01'), (_amber, 1.4), reason: 'and is the amber card, as before this batch');
    await _open(tester, <PageRow>[
      _offer('01', status: 'approved', chip: 'done', visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'proposed', proposedByMe: false),
    ]);
    expect(_tag('01', 'visit'), findsNothing, reason: 'a finished project takes no visit: nothing asked of him');
  });

  group('the rule itself (offerUpdatesFor)', () {
    ServiceApplication offerOf(PageRow row) => ServiceApplication.fromJson(row.data);

    test('locked drops the tag and the tone of the price line and the schedule line; unlocked keeps them; the words never change', () {
      final ServiceApplication a = offerOf(_offer('01', negotiation: 'countered', thread: customerCounter['thread']!, schedule: customerProposes));
      final Map<String, OfferUpdate> open = <String, OfferUpdate>{for (final OfferUpdate u in offerUpdatesFor(a)) u.what: u};
      final Map<String, OfferUpdate> shut = <String, OfferUpdate>{for (final OfferUpdate u in offerUpdatesFor(a, locked: true)) u.what: u};
      expect(open.keys, shut.keys, reason: 'both lines stay');
      for (final String what in <String>['negotiation', 'schedule']) {
        expect((open[what]!.tag, open[what]!.tone), ('بانتظار ردك', OfferUpdateTone.owed), reason: '$what open');
        expect((shut[what]!.tag, shut[what]!.tone), ('', OfferUpdateTone.plain), reason: '$what locked');
        expect((shut[what]!.title, shut[what]!.detail, shut[what]!.icon), (open[what]!.title, open[what]!.detail, open[what]!.icon), reason: 'the rest of the line: $what');
      }
    });

    test('locked is false by default, so every other caller reads as before', () {
      final ServiceApplication a = offerOf(_offer('01', negotiation: 'countered', thread: customerCounter['thread']!));
      expect(offerUpdatesFor(a).single.tag, 'بانتظار ردك');
    });

    test('an offer that is not pending draws neither line, locked or not', () {
      final ServiceApplication a = offerOf(_offer('01', status: 'rejected', negotiation: 'countered', thread: customerCounter['thread']!, schedule: customerProposes));
      expect(offerUpdatesFor(a), isEmpty);
      expect(offerUpdatesFor(a, locked: true), isEmpty);
    });
  });
}
