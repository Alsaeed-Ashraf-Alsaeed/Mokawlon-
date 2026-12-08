// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي»'s card says what the customer did, DRAWN. The owner, 18 Nov 2026, first-hand: «in the contractor on my offers
// in the offers page if the user did anything like modify offer price or the offer set a time for the contractor to come
// you have to display this in the ouuter offer card of the contractor not in the details page only». Every row goes in
// as D19 sends it (its `thread` and `visit`) and through the API client's own mapping, `offerJsonFromApi`, so a wire
// name the app stopped reading fails here too. Every word expected is written out, never read from the page's code.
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
    num price = 50000}) {
  final Map<String, dynamic> wire = <String, dynamic>{
    'id': 'q$n', 'requestId': _project(n), 'message': 'عرض', 'price': price, 'durationDays': 30, 'validDays': 0,
    'materials': 'unspecified', 'vat': 'unspecified', 'vatRate': 0, 'status': status, 'negotiation': negotiation,
    'rounds': thread.length, 'visit': <String, dynamic>{'at': visitAt, 'status': visitStatus, 'proposedByMe': proposedByMe},
    'filedAt': '2026-11-1${n.substring(1)}T08:00:00.000Z', 'decidedAt': null, 'lostToHire': false,
    'proposedStages': const <dynamic>[], 'costLabour': 0, 'costMaterials': 0, 'costEquipment': 0, 'costOther': 0,
    'contractor': <String, dynamic>{'id': 'c', 'name': 'مقاول', 'slug': 's', 'imageUrl': ''},
    'request': <String, dynamic>{'id': _project(n), 'slug': 'p', 'details': 'مشروع $n', 'status': 'open', 'cityId': null},
    'chip': status == 'pending' ? 'open' : 'notAccepted', 'thread': thread, 'schedule': schedule,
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

  // B review, L-3: «عروضي» tells the contractor a schedule answer is owed, the way a price counter gets «بانتظار ردك».
  testWidgets('L-3: THE CUSTOMER\'S «موعد جديد» waits on the contractor: the card says what was proposed with «بانتظار ردك» and is drawn amber; his OWN waits on the customer and leaves the card plain',
      (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', schedule: <Map<String, dynamic>>[_sched(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25')]),
      _offer('02', schedule: <Map<String, dynamic>>[_sched(1, 'proposed', 'contractor', start: '2026-12-08', end: '2026-12-28')]),
    ]);
    expect(_words(tester, _update('01', 'schedule')), <String>['العميل اقترح موعدًا جديدًا', 'من 5 ديسمبر إلى 25 ديسمبر', 'بانتظار ردك']);
    expect(_words(tester, _tag('01', 'schedule')), <String>['بانتظار ردك']);
    expect(_border(tester, '01'), (_amber, 1.4));
    expect(_words(tester, _update('02', 'schedule')), <String>['اقترحت موعدًا جديدًا', 'من 8 ديسمبر إلى 28 ديسمبر', 'بانتظار رد العميل']);
    expect(_border(tester, '02').$1, isNot(_amber), reason: 'nothing owed by the contractor on 02');
  });

  testWidgets('L-3: no schedule line where nothing was proposed or the offer is closed; an ANSWER says what it was, with the dates it agreed, and asks '
      'nothing (no tag, never amber): refused either way, agreed either way, the ten rows over (the owner, 8 Dec 2026: «anything the user chanegs on '
      'the stepper should be refelcted every where else», as the price talk\'s answers are)', (WidgetTester tester) async {
    final List<Map<String, dynamic>> ten = <Map<String, dynamic>>[
      for (int i = 1; i <= 9; i++) _sched(i, 'refused', i.isEven ? 'customer' : 'contractor'),
      _sched(10, 'refused', 'customer'),
    ];
    await _open(tester, <PageRow>[
      _offer('01'),
      _offer('02', schedule: <Map<String, dynamic>>[_sched(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25'), _sched(2, 'refused', 'contractor')]),
      _offer('03', schedule: <Map<String, dynamic>>[
        _sched(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25'),
        _sched(2, 'accepted', 'contractor', start: '2026-12-05', end: '2026-12-25'),
      ]),
      _offer('04', schedule: ten),
      _offer('05', status: 'rejected', schedule: <Map<String, dynamic>>[_sched(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25')]),
      _offer('06', schedule: <Map<String, dynamic>>[
        _sched(1, 'proposed', 'contractor', start: '2026-12-08', end: '2026-12-28'),
        _sched(2, 'accepted', 'customer', start: '2026-12-08', end: '2026-12-28'),
      ]),
      _offer('07', schedule: <Map<String, dynamic>>[_sched(1, 'proposed', 'contractor', start: '2026-12-08', end: '2026-12-28'), _sched(2, 'refused', 'customer')]),
    ]);
    final Map<String, List<String>?> said = <String, List<String>?>{
      '01': null,
      '02': <String>['اعتذرت عن موعد العميل'],
      '03': <String>['وافقت على موعد العميل', 'من 5 ديسمبر إلى 25 ديسمبر'],
      '04': <String>['لم يوافق العميل على الموعد الجديد'],
      '05': null,
      '06': <String>['وافق العميل على الموعد الجديد', 'من 8 ديسمبر إلى 28 ديسمبر'],
      '07': <String>['لم يوافق العميل على الموعد الجديد'],
    };
    for (final MapEntry<String, List<String>?> e in said.entries) {
      final String n = e.key;
      if (int.parse(n) >= 4) await tester.scrollUntilVisible(_pill(n), 300, scrollable: find.byType(Scrollable).last);
      if (e.value == null) {
        expect(_update(n, 'schedule'), findsNothing, reason: n);
      } else {
        expect(_words(tester, _update(n, 'schedule')), e.value, reason: n);
        expect(_tag(n, 'schedule'), findsNothing, reason: '$n: an answer asks nothing');
      }
      expect(_border(tester, n).$1, isNot(_amber), reason: n);
    }
  });

  testWidgets('L-3: a price counter AND a schedule proposal waiting: both lines, each with its tag, the price first', (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', negotiation: 'countered',
          thread: <Map<String, dynamic>>[_round(1, 'customer', 'counter', price: 45000)],
          schedule: <Map<String, dynamic>>[_sched(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25')]),
    ]);
    expect(_words(tester, _tag('01', 'negotiation')), <String>['بانتظار ردك']);
    expect(_words(tester, _tag('01', 'schedule')), <String>['بانتظار ردك']);
    expect(tester.getTopLeft(_update('01', 'negotiation')).dy, lessThan(tester.getTopLeft(_update('01', 'schedule')).dy));
  });

  testWidgets('THE CUSTOMER\'S NEW PRICE is on the card, beside the one it would replace, with the duration and «بانتظار ردك»; the card is drawn amber', (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', negotiation: 'countered', thread: <Map<String, dynamic>>[_round(1, 'customer', 'counter', price: 45000, days: 20)]),
    ]);
    expect(_words(tester, _update('01', 'negotiation')),
        <String>['العميل اقترح سعرًا جديدًا', '45,000 ريال بدل 50,000 ريال · مدة التنفيذ 20 يومًا', 'بانتظار ردك']);
    expect(_words(tester, _tag('01', 'negotiation')), <String>['بانتظار ردك']);
    expect(_border(tester, '01'), (_amber, 1.4));
  });

  testWidgets('a duration alone, from the customer, says «مدة جديدة»; the contractor\'s own counter waits on the customer and leaves the card plain', (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', negotiation: 'countered', thread: <Map<String, dynamic>>[_round(1, 'customer', 'counter', days: 15)]),
      _offer('02', negotiation: 'countered', price: 48000, thread: <Map<String, dynamic>>[
        _round(1, 'customer', 'counter', price: 45000), _round(2, 'contractor', 'counter', price: 48000),
      ]),
    ]);
    expect(_words(tester, _update('01', 'negotiation')), <String>['العميل اقترح مدة جديدة', 'مدة التنفيذ 15 يومًا', 'بانتظار ردك']);
    expect(_words(tester, _update('02', 'negotiation')), <String>['اقترحت سعرًا جديدًا', '48,000 ريال', 'بانتظار رد العميل']);
    expect(_border(tester, '02').$1, isNot(_amber));
  });

  testWidgets('an answered price: the customer agreed (with the number), the customer refused, the contractor agreed', (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', negotiation: 'agreed', price: 48000, thread: <Map<String, dynamic>>[
        _round(1, 'customer', 'counter', price: 45000), _round(2, 'contractor', 'counter', price: 48000),
        _round(3, 'customer', 'accepted', price: 48000),
      ]),
      _offer('02', negotiation: 'declined', thread: <Map<String, dynamic>>[
        _round(1, 'contractor', 'counter', price: 52000), _round(2, 'customer', 'declined'),
      ]),
      _offer('03', negotiation: 'agreed', price: 45000, thread: <Map<String, dynamic>>[
        _round(1, 'customer', 'counter', price: 45000), _round(2, 'contractor', 'accepted', price: 45000),
      ]),
    ]);
    expect(_words(tester, _update('01', 'negotiation')), <String>['وافق العميل على السعر المقترح', '48,000 ريال']);
    expect(_words(tester, _update('02', 'negotiation')), <String>['لم يوافق العميل على السعر المقترح']);
    expect(_words(tester, _update('03', 'negotiation')), <String>['وافقت على سعر العميل', '45,000 ريال']);
    for (final String n in <String>['01', '02', '03']) {
      expect(_tag(n, 'negotiation'), findsNothing, reason: 'an answered price waits on nobody: $n');
      expect(_border(tester, n).$1, isNot(_amber));
    }
  });

  testWidgets('THE VISIT: the customer asked (yours to answer, amber), you asked (the customer\'s), confirmed, and the customer declined yours', (WidgetTester tester) async {
    // As D19 sends them, instants in UTC, drawn on Riyadh's clock whatever zone the machine is on (the path walk, 22 Nov 2026:
    // the UTC hour was drawn): 13:00Z is 4:00 م and 06:30Z is 9:30 ص in Riyadh, on 6 December 2026, a Sunday.
    await _open(tester, <PageRow>[
      _offer('01', visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'proposed', proposedByMe: false),
      _offer('02', visitAt: '2026-12-06T06:30:00.000Z', visitStatus: 'proposed', proposedByMe: true),
      _offer('03', visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'confirmed', proposedByMe: true),
      _offer('04', visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'declined', proposedByMe: true),
    ]);
    expect(_words(tester, _update('01', 'visit')), <String>['العميل طلب معاينة للموقع', 'الأحد 6 ديسمبر، 4:00 م', 'بانتظار ردك']);
    expect(_border(tester, '01'), (_amber, 1.4));
    expect(_words(tester, _update('02', 'visit')), <String>['اقترحت موعد معاينة', 'الأحد 6 ديسمبر، 9:30 ص', 'بانتظار تأكيد العميل']);
    expect(_words(tester, _update('03', 'visit')), <String>['معاينة مؤكدة', 'الأحد 6 ديسمبر، 4:00 م']);
    for (final String n in <String>['02', '03']) {
      expect(_border(tester, n).$1, isNot(_amber), reason: 'nothing owed by the contractor on $n');
    }
    // The fourth card is below the fold of a lazy list: scrolled to, so it is built before it is read.
    await tester.scrollUntilVisible(_pill('04'), 300, scrollable: find.byType(Scrollable).last);
    await tester.pump(const Duration(milliseconds: 600));
    expect(_words(tester, _update('04', 'visit')), <String>['اعتذر العميل عن موعد المعاينة', 'الأحد 6 ديسمبر، 4:00 م']);
    expect(_border(tester, '04').$1, isNot(_amber), reason: 'nothing owed by the contractor on 04');
  });

  testWidgets('both at once: the two lines, what is owed first; a decided offer draws no price talk and owes no visit answer; a quiet offer draws nothing', (WidgetTester tester) async {
    await _open(tester, <PageRow>[
      _offer('01', negotiation: 'countered', visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'confirmed', proposedByMe: true,
          thread: <Map<String, dynamic>>[_round(1, 'customer', 'counter', price: 45000)]),
      _offer('02', status: 'rejected', negotiation: 'countered', visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'proposed',
          thread: <Map<String, dynamic>>[_round(1, 'customer', 'counter', price: 45000)]),
      _offer('03'),
    ]);
    final double owedTop = tester.getTopLeft(_update('01', 'negotiation')).dy;
    expect(owedTop, lessThan(tester.getTopLeft(_update('01', 'visit')).dy), reason: 'the move owed is not first');
    expect(_update('02', 'negotiation'), findsNothing);
    expect(_words(tester, _update('02', 'visit')), <String>['العميل طلب معاينة للموقع', 'الأحد 6 ديسمبر، 4:00 م']);
    expect(_border(tester, '02').$1, isNot(_amber));
    expect(_pill('03'), findsOneWidget);
    expect(_update('03', 'negotiation'), findsNothing);
    expect(_update('03', 'visit'), findsNothing);
  });

  testWidgets('it fits: a small phone at large text draws all three lines without running past the card', (WidgetTester tester) async {
    await _open(
      tester,
      <PageRow>[
        _offer('01', negotiation: 'countered', price: 1250000, visitAt: '2026-12-06T13:00:00.000Z', visitStatus: 'proposed',
            thread: <Map<String, dynamic>>[_round(1, 'customer', 'counter', price: 1180000, days: 120)],
            schedule: <Map<String, dynamic>>[_sched(1, 'proposed', 'customer', start: '2026-12-05', end: '2027-03-25')]),
      ],
      size: const Size(360, 740),
      scale: 1.3,
    );
    expect(tester.takeException(), isNull);
    expect(_update('01', 'negotiation'), findsOneWidget);
    expect(_update('01', 'schedule'), findsOneWidget, reason: 'L-3: the schedule line fits with the other two');
    expect(_update('01', 'visit'), findsOneWidget);
  });
}
