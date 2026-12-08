// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «العروض على هذا المشروع» as design C (the owner, 17 Nov 2026, first-hand: «for the orffers page 1-remove the card on top
// that shows the project details becuase the user already knows , and on the top the sorkting and add the best rated , and
// remove the lines to the right and the buttons belwo should be way better than that show me a lof of designs before
// desiging any», then, of the designs shown, «do C»): no project card on top and no line down the offers' side; the count
// and one «ترتيب» button at the very top, «الأفضل تقييمًا» its fourth order; on each offer its contractor's stars, «قبول»
// beside the price in a tinted strip, and a row of icons at its end — «الملف», «مراسلة», «سعر مقابل», «معاينة», «رفض».
// The publisher's project page keeps what 16 Nov gave it: no map card and no «جاهز للتسعير» (a contractor keeps the
// readiness). Every word and number expected is written out here, never read from the pages' code.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/project_strip.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';

const String _me = '+966500000001';

AskedService _project({required bool mine, String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cc01', 'customerName': '', 'customerImageUrl': '',
      'customerPhone': mine ? _me : '', 'date': DateTime.now().toUtc().toIso8601String(), 'isOpen': status == 'open',
      'status': status, 'location': 'الرياض', 'districtName': 'الملقا', 'projectType': 'bathroom',
      'contractScope': 'supplyAndInstall', 'serviceDetails': 'ترميم حمام', 'services': <String>['سباك'],
      'applicationsCount': 3, 'images': <String>[], 'lat': 24.8, 'lng': 46.6,
      'specs': <String, dynamic>{'bathroomSubType': 'حمام عائلي مشترك', 'replumb': true},
    });

/// An offer as D11 hands it to the page, its contractor's stars among it (what `quoteRowJsonFromApi` maps them to).
ServiceApplication _offer(String id, num price,
        {double? rating, int count = 0, double? fair, String status = 'pending', int days = 21, int hoursAgo = 1,
        String name = '', Map<String, dynamic> extra = const <String, dynamic>{}}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': name.isEmpty ? 'مقاول $id' : name, 'contractorPhone': '',
      'status': status, 'message': 'عرض $id', 'price': price, 'durationDays': days, 'vat': 'included',
      'date': DateTime.now().toUtc().subtract(Duration(hours: hoursAgo)).toIso8601String(),
      if (rating != null) 'contractorRating': rating, 'contractorRatingCount': count,
      if (fair != null) 'contractorFair': fair,
      ...extra,
    });

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  final List<String> rejected = <String>[];
  /// D18: the one quote, read from the same rows as the list (offrw B6b).
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async => rejected.add(quote.apiId);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// A chat that can address every contractor, so «مراسلة» is drawn where the page allows it.
class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Cubit extends UsersCubit {
  _Cubit(this.quotes, {required bool customer}) {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    currentUserModel =
        UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': customer});
  }
  final _Quotes quotes;
  @override
  String get phone => _me;
  @override
  Future<AskedService?> mineDetail(AskedService request) async => request;
  @override
  Future<AskedService?> mineDetailById(String id) async => null;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
}

/// The project page; with [offers], the publisher's «العروض على هذا المشروع» instead, where the offers are. A tall
/// phone by default, so every offer is laid out; [size] and [scale] for a small one with large text.
Future<_Cubit> _pump(WidgetTester tester,
    {required bool mine, List<ServiceApplication>? rows, bool offers = false, String status = 'open',
    Size size = const Size(400, 4000), double scale = 1}) async {
  isGuestUser = false;
  userPhone = _me;
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = size * 3;
  addTearDown(tester.view.reset);
  final _Cubit cubit = _Cubit(_Quotes(rows ?? <ServiceApplication>[]), customer: mine);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>.value(value: cubit),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit(store: _Chat())),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: offers
                ? ProjectOffersPage(askedService: _project(mine: mine, status: status))
                : FullAskedServcePoge(askedService: _project(mine: mine, status: status)),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester);
  return cubit;
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Finder _card(String id) => find.byKey(ValueKey<String>('offerCard-api:$id'));
Finder _in(String id, Finder what) => find.descendant(of: _card(id), matching: what);
double _top(WidgetTester tester, String id) => tester.getRect(_card(id)).top;

/// The words of an offer's buttons in reading order, row by row from the top and, in a row, right to left (the owner, 8 Dec 2026: two to
/// a row, a hint under each): each button's word, not the hint under it ([_hints]).
List<String> _footer(WidgetTester tester, String id) => _cells(tester, id, 'offerCellLabel');

/// The hint under each of an offer's buttons, in the same order.
List<String> _hints(WidgetTester tester, String id) => _cells(tester, id, 'offerCellHint');

List<String> _cells(WidgetTester tester, String id, String part) {
  final Finder footer = find.byKey(ValueKey<String>('offerFooter-api:$id'));
  final List<Element> words = find.descendant(of: footer, matching: find.byKey(ValueKey<String>(part))).evaluate().toList()
    ..sort((Element a, Element b) {
      final Offset pa = tester.getTopRight(find.byWidget(a.widget)), pb = tester.getTopRight(find.byWidget(b.widget));
      return (pa.dy - pb.dy).abs() > 1 ? pa.dy.compareTo(pb.dy) : pb.dx.compareTo(pa.dx);
    });
  return <String>[for (final Element e in words) (e.widget as Text).data ?? ''];
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  // a: five ratings at 5.0; b: twenty at 4.9 (the owner's own example: b ranks above a); c: no rating, and the newest.
  List<ServiceApplication> three() => <ServiceApplication>[
        _offer('c', 41000, hoursAgo: 1, days: 30),
        _offer('a', 36000, rating: 5.0, count: 5, fair: 4.5, hoursAgo: 2, days: 14),
        _offer('b', 32500, rating: 4.9, count: 20, fair: 4.72, hoursAgo: 3, days: 21),
      ];

  testWidgets('NO PROJECT CARD ON TOP AND NO LINE DOWN THE SIDE: the count and the order are the page\'s first row, right '
      'under its bar, and each offer is a card of its own with the page\'s margin the same on both sides', (WidgetTester tester) async {
    await _pump(tester, mine: true, rows: three(), offers: true);
    expect(find.byType(ProjectStrip), findsNothing, reason: '«remove the card on top that shows the project details»');
    expect(tester.getRect(find.byKey(const ValueKey<String>('offersTopBand'))).top, tester.getRect(find.byType(AppBar)).bottom);
    for (final String id in <String>['a', 'b', 'c']) {
      expect(_card(id), findsOneWidget, reason: id);
      final Rect r = tester.getRect(_card(id));
      // No gutter on the start side for a line to run down («remove the lines to the right»).
      expect(r.left, moreOrLessEquals(400 - r.right), reason: '$id: the margins differ, so something sits beside the card');
      expect(r.left, greaterThan(0));
    }
  });

  testWidgets('THE ORDER: «3 عروض» and one «ترتيب: الأحدث» button; it opens the four orders, «الأفضل تقييمًا» the fourth; picked, '
      'the offers stand as the board ranks contractors — twenty ratings at 4.9 above five at 5.0, no rating last — and the '
      'button names it', (WidgetTester tester) async {
    await _pump(tester, mine: true, rows: three(), offers: true);
    expect(find.text('3 عروض'), findsOneWidget);
    expect(find.text('ترتيب: الأحدث'), findsOneWidget);
    expect(<bool>[_top(tester, 'c') < _top(tester, 'a'), _top(tester, 'a') < _top(tester, 'b')], <bool>[true, true],
        reason: 'the newest first until asked');
    await tester.tap(find.byKey(const ValueKey<String>('offersPageSort')));
    await _frames(tester);
    final List<String> orders = <String>['الأحدث', 'الأقل سعرًا', 'الأسرع تنفيذًا', 'الأفضل تقييمًا'];
    final List<double> rows = <double>[
      for (final String o in orders)
        tester.getCenter(find.descendant(of: find.byType(PopupMenuItem<QuoteSort>), matching: find.text(o))).dy,
    ];
    expect(<bool>[for (int i = 1; i < rows.length; i++) rows[i - 1] < rows[i]], <bool>[true, true, true],
        reason: 'the four in the order the owner was shown them');
    await tester.tap(find.descendant(of: find.byType(PopupMenuItem<QuoteSort>), matching: find.text('الأفضل تقييمًا')));
    await _frames(tester);
    expect(find.text('ترتيب: الأفضل تقييمًا'), findsOneWidget);
    expect(<bool>[_top(tester, 'b') < _top(tester, 'a'), _top(tester, 'a') < _top(tester, 'c')], <bool>[true, true],
        reason: 'b (20 at 4.9) above a (5 at 5.0), and c (no rating) last');
    // CONTROL: the cheapest order is another order.
    await tester.tap(find.byKey(const ValueKey<String>('offersPageSort')));
    await _frames(tester);
    await tester.tap(find.descendant(of: find.byType(PopupMenuItem<QuoteSort>), matching: find.text('الأقل سعرًا')));
    await _frames(tester);
    expect(<bool>[_top(tester, 'b') < _top(tester, 'a'), _top(tester, 'a') < _top(tester, 'c')], <bool>[true, true]);
    expect(find.text('ترتيب: الأقل سعرًا'), findsOneWidget);
  });

  testWidgets('THE STARS on each offer are its contractor\'s, as their card draws them — «4.9 (20)», «5.0 (5)», «جديد» with '
      'none — and «الأفضل تقييمًا» marks the best of two rated or more, on that offer alone', (WidgetTester tester) async {
    await _pump(tester, mine: true, rows: three(), offers: true);
    expect(_in('b', find.text('4.9 (20)')), findsOneWidget);
    expect(_in('a', find.text('5.0 (5)')), findsOneWidget);
    expect(_in('c', find.text('جديد')), findsOneWidget);
    expect(find.text('0.0'), findsNothing, reason: 'no rating is never drawn as a number');
    expect(find.text('الأفضل تقييمًا'), findsOneWidget, reason: 'the mark, once (the order\'s menu is closed)');
    expect(_in('b', find.text('الأفضل تقييمًا')), findsOneWidget, reason: 'on b, the board\'s first');
    // CONTROL: one rated contractor is the best of nothing.
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 36000, rating: 5.0, count: 5, fair: 4.5), _offer('c', 41000, hoursAgo: 2),
    ]);
    expect(_in('a', find.text('5.0 (5)')), findsOneWidget);
    expect(find.text('الأفضل تقييمًا'), findsNothing);
  });

  testWidgets('THE ORDER IS DRAWN where two offers can be ranked by one of its orders — two rated offers with neither a price '
      'nor a duration among them — and not where none can, nor over one offer; the count stays', (WidgetTester tester) async {
    final Finder sort = find.byKey(const ValueKey<String>('offersPageSort'));
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 0, days: 0, rating: 4.0, count: 3, fair: 4.0), _offer('b', 0, days: 0, rating: 4.5, count: 8, fair: 4.3, hoursAgo: 2),
    ]);
    expect(<int>[sort.evaluate().length, find.text('عرضان').evaluate().length], <int>[1, 1], reason: 'two rated, no price');
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 0, days: 0), _offer('b', 0, days: 0, hoursAgo: 2),
    ]);
    expect(<int>[sort.evaluate().length, find.text('عرضان').evaluate().length], <int>[0, 1], reason: 'nothing to rank by');
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[_offer('a', 36000, rating: 4.0, count: 3, fair: 4.0)]);
    expect(<int>[sort.evaluate().length, find.text('عرض واحد').evaluate().length], <int>[0, 1], reason: 'one offer');
  });

  testWidgets('«قبول» IS IN THE ROW OF BUTTONS that ends each offer that can still be accepted (the owner, 7 Dec 2026: «the accept button on '
      'the user side in the offer card should be below in the last row with the other buttons»), no longer beside the price; a withdrawn one '
      'has none, and once one is hired none has', (WidgetTester tester) async {
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 36000), _offer('b', 32500, hoursAgo: 2), _offer('w', 30000, hoursAgo: 3, status: 'withdrawn'),
    ]);
    for (final String id in <String>['a', 'b']) {
      final Finder strip = _in(id, find.byKey(const ValueKey<String>('offerPriceStrip')));
      expect(find.descendant(of: strip, matching: find.text('قبول')), findsNothing, reason: '$id: not beside the price');
      expect(find.descendant(of: strip, matching: find.textContaining('ريال')), findsOneWidget, reason: '$id: the strip keeps its price');
      expect(_footer(tester, id), contains('قبول'), reason: '$id: in the bottom row');
      expect(find.descendant(of: find.byKey(ValueKey<String>('offerFooter-api:$id')), matching: find.byKey(ValueKey<String>('offerAccept-api:$id'))),
          findsOneWidget, reason: '$id: the accept itself, by its key, is a cell of that row');
    }
    expect(_in('w', find.text('قبول')), findsNothing);
    expect(_in('w', find.text('سحب المقاول عرضه')), findsOneWidget, reason: 'CONTROL: the withdrawn card says so');
    await _pump(tester, mine: true, offers: true, status: 'inProgress', rows: <ServiceApplication>[
      _offer('h', 36000, status: 'approved'), _offer('b', 32500, hoursAgo: 2, status: 'rejected'),
    ]);
    expect(_in('h', find.text('مقبول - جارٍ')), findsOneWidget, reason: 'CONTROL: the hire is drawn, its work going on');
    expect(_in('b', find.text('مرفوض')), findsOneWidget, reason: 'refused on its own, not turned out by the hire');
    expect(find.text('قبول'), findsNothing, reason: 'one hire per project');
  });

  testWidgets('THE ICONS AT AN OFFER\'S END, from its start: «الملف», «سعر مقابل», «معاينة», «قبول» and «رفض» on an offer still '
      'to decide, «رفض» in red; a withdrawn offer keeps «الملف»; the hired one «الملف», «مراسلة» (its chat) and «معاينة». '
      '«مراسلة» is on the ACCEPTED offer alone (the owner, 8 Dec 2026: «this should only work if the user accepts the offer»)',
      (WidgetTester tester) async {
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 36000), _offer('w', 30000, hoursAgo: 3, status: 'withdrawn'), _offer('r', 32000, hoursAgo: 4, status: 'rejected'),
    ]);
    expect(_footer(tester, 'a'), <String>['الملف', 'سعر مقابل', 'معاينة', 'قبول', 'رفض'], reason: '«قبول» beside «رفض», the decision pair');
    expect(tester.widget<Text>(_in('a', find.text('رفض'))).style?.color, const Color(0xFFB3261E), reason: 'in red');
    expect(tester.widget<Text>(_in('a', find.text('قبول'))).style?.color, Colors.white, reason: 'white on the filled green: the decision');
    expect(tester.widget<Text>(_in('a', find.text('الملف'))).style?.color, isNot(const Color(0xFFB3261E)));
    expect(_footer(tester, 'w'), <String>['الملف']);
    for (final String id in <String>['a', 'w', 'r']) {
      expect(find.byKey(ValueKey<String>('offerMessage-api:$id')), findsNothing, reason: '$id: not accepted, so no chat from its card');
      expect(_footer(tester, id), isNot(contains('مراسلة')), reason: '$id: nor the word');
    }
    expect(find.text('مراسلة'), findsNothing, reason: 'no offer on the page is accepted: no «مراسلة» anywhere on it');
    // The hired offer beside the offers it beat, in one view: its «مراسلة» stands, theirs does not.
    await _pump(tester, mine: true, offers: true, status: 'inProgress', rows: <ServiceApplication>[
      _offer('h', 36000, status: 'approved'), _offer('x', 30000, hoursAgo: 3, status: 'rejected'),
    ]);
    expect(_footer(tester, 'h'), <String>['الملف', 'مراسلة', 'معاينة']);
    expect(find.byKey(const ValueKey<String>('offerMessage-api:h')), findsOneWidget, reason: 'CONTROL: the accepted offer keeps its chat');
    expect(find.byKey(const ValueKey<String>('offerMessage-api:x')), findsNothing, reason: 'the offer it beat has none');
    expect(find.text('فتح المحادثة'), findsNothing, reason: 'the hire\'s chat is its «مراسلة», not a second door');
  });

  testWidgets('THE BUTTONS THAT END AN OFFER are compact, two to a row, inside the card (the owner, 8 Dec 2026, first-hand: «make them more '
      'compact and two buttons of eeach row and all of the offer card should be look like one card»), «قبول» and «رفض» together on the last '
      'row, each with the line under its word that says what it does («listed vertical with a hit below each»; the lines approved: '
      '«1-approved»); «موعد جديد» among them on an offer with dates; the line is part of its button', (WidgetTester tester) async {
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('d', 36000, extra: <String, dynamic>{'startsOn': '2027-01-10', 'endsOn': '2027-02-10'}),
    ]);
    expect(_footer(tester, 'd'), <String>['الملف', 'سعر مقابل', 'موعد جديد', 'معاينة', 'قبول', 'رفض']);
    expect(_hints(tester, 'd'), <String>[
      'اعرض ملف المقاول: تقييماته وأعماله السابقة',
      'اقترح على المقاول سعرًا آخر، ويرد عليه بالقبول أو الرفض أو بسعر جديد',
      'اقترح تاريخ بدء وتاريخ انتهاء آخرين لتنفيذ العمل، ويرد عليهما المقاول',
      'اقترح يومًا ووقتًا يزور فيه المقاول موقع المشروع',
      'اختر هذا المقاول لتنفيذ المشروع، ويُعتذر عن بقية العروض',
      'ارفض هذا العرض، ويُبلَّغ المقاول بذلك',
    ]);
    final Finder footer = find.byKey(const ValueKey<String>('offerFooter-api:d'));
    final Rect card = tester.getRect(_card('d'));
    Rect at(String button) => tester.getRect(find.descendant(of: footer, matching: find.byKey(ValueKey<String>(button))));
    const List<List<String>> rows = <List<String>>[
      <String>['offerProfile-api:d', 'offerCounter-api:d'],
      <String>['scheduleNew', 'offerVisit-api:d'],
      <String>['offerAccept-api:d', 'offerReject-api:d'],
    ];
    for (int r = 0; r < rows.length; r++) {
      final Rect first = at(rows[r][0]), second = at(rows[r][1]);
      expect(first.top, moreOrLessEquals(second.top, epsilon: 0.5), reason: 'row $r: side by side');
      expect(first.height, moreOrLessEquals(second.height, epsilon: 0.5), reason: 'row $r: as tall as each other');
      expect(first.left, greaterThan(second.right - 0.5), reason: 'row $r: the first at the start (the right)');
      expect(first.width, moreOrLessEquals(second.width, epsilon: 0.5), reason: 'row $r: halves');
      expect(first.width, lessThan(card.width / 2), reason: 'row $r: two to a row');
      // Inside the card, never across its edge: the buttons are part of it.
      expect(<bool>[first.right < card.right - 4, second.left > card.left + 4], <bool>[true, true], reason: 'row $r: inside the card');
      if (r > 0) expect(first.top, greaterThan(at(rows[r - 1][0]).bottom - 0.5), reason: 'row $r: under row ${r - 1}');
    }
    Finder part(String button, String key) =>
        find.descendant(of: find.byKey(ValueKey<String>(button)), matching: find.byKey(ValueKey<String>(key)));
    for (final String b in rows.expand((List<String> r) => r)) {
      expect(tester.getTopLeft(part(b, 'offerCellHint')).dy, greaterThan(tester.getBottomLeft(part(b, 'offerCellLabel')).dy - 0.5),
          reason: '$b: the line under its word');
    }
    // A press on the line under «موعد جديد» is a press on the button: the sheet of new dates opens.
    await tester.tap(part('scheduleNew', 'offerCellHint'));
    await _frames(tester);
    expect(find.byKey(const ValueKey<String>('scheduleSend')), findsOneWidget);
  });

  testWidgets('THE DECISION IS NEVER SPLIT: with an odd number of other buttons the last of them has its row alone, and «قبول» and «رفض» '
      'still share the last; a card with «الملف» alone draws it across its row', (WidgetTester tester) async {
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 36000), _offer('w', 30000, hoursAgo: 3, status: 'withdrawn'),
    ]);
    expect(_footer(tester, 'a'), <String>['الملف', 'سعر مقابل', 'معاينة', 'قبول', 'رفض'], reason: 'CONTROL: three doors, then the decision');
    final Finder footer = find.byKey(const ValueKey<String>('offerFooter-api:a'));
    Rect at(String button) => tester.getRect(find.descendant(of: footer, matching: find.byKey(ValueKey<String>(button))));
    final Rect profile = at('offerProfile-api:a'), visit = at('offerVisit-api:a'), accept = at('offerAccept-api:a'), refuse = at('offerReject-api:a');
    expect(visit.width, moreOrLessEquals(profile.width * 2 + 8.w, epsilon: 1), reason: '«معاينة» alone: its row\'s width');
    expect(accept.top, moreOrLessEquals(refuse.top, epsilon: 0.5), reason: '«قبول» and «رفض» on one row');
    expect(accept.top, greaterThan(visit.bottom - 0.5), reason: 'under «معاينة»');
    final Rect alone = tester.getRect(find.byKey(const ValueKey<String>('offerProfile-api:w')));
    expect(alone.width, moreOrLessEquals(visit.width, epsilon: 1), reason: 'the withdrawn card\'s «الملف» across its row');
  });

  // price talks (owner 18 Nov): a contractor's price that waits on the customer is answered ON THE CARD — «قبول السعر X ريال»,
  // «رفض السعر», «سعر آخر» — and the footer's «ردّ على السعر» is gone.
  testWidgets('A COUNTER THE CONTRACTOR MADE is answered on the card, its three answers in place of the footer\'s «ردّ على السعر»', (WidgetTester tester) async {
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 36000, extra: <String, dynamic>{
        'negotiation': 'countered',
        'rounds': <Map<String, dynamic>>[
          <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 39000, 'at': DateTime.now().toUtc().toIso8601String()},
        ],
      }),
    ]);
    expect(_footer(tester, 'a'), <String>['الملف', 'معاينة', 'قبول', 'رفض'], reason: 'no «مراسلة» before the hire (8 Dec)');
    expect(_in('a', find.text('قبول السعر 39,000 ريال')), findsOneWidget);
    expect(_in('a', find.text('رفض السعر')), findsOneWidget);
    expect(_in('a', find.text('سعر آخر')), findsOneWidget);
  });

  testWidgets('«معاينة» asks the day of the visit; a visit already in play is said on the card with its own answers instead, '
      'and «معاينة» is not drawn a second time', (WidgetTester tester) async {
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[_offer('a', 36000)]);
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'no visit yet: nothing on the card but the icon');
    await tester.tap(_in('a', find.text('معاينة')));
    await _frames(tester);
    expect(find.text('اختر يوم المعاينة'), findsOneWidget, reason: 'the day is asked');
    await tester.tap(find.text('إلغاء'));
    await _frames(tester);
    final String tomorrow = DateTime.now().toUtc().add(const Duration(days: 1)).toIso8601String();
    await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[
      _offer('a', 36000, extra: <String, dynamic>{'visitAt': tomorrow, 'visitStatus': 'proposed', 'visitProposedByMe': false}),
    ]);
    expect(_in('a', find.byType(SiteVisitCard)), findsOneWidget);
    expect(_in('a', find.text('يناسبني')), findsOneWidget, reason: 'the contractor proposed: the customer answers on the card');
    expect(_footer(tester, 'a'), <String>['الملف', 'سعر مقابل', 'قبول', 'رفض'], reason: 'no «مراسلة» before the hire (8 Dec)');
  });

  testWidgets('«رفض» asks first, and turns the offer down through the seam', (WidgetTester tester) async {
    final _Cubit cubit = await _pump(tester, mine: true, offers: true, rows: <ServiceApplication>[_offer('a', 36000)]);
    await tester.tap(_in('a', find.text('رفض')));
    await _frames(tester);
    expect(find.text('رفض العرض'), findsOneWidget, reason: 'the dialog asks');
    expect(cubit.quotes.rejected, isEmpty, reason: 'nothing sent before the answer');
    await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.text('رفض')));
    await _frames(tester);
    expect(cubit.quotes.rejected, <String>['a']);
  });

  testWidgets('ON A SMALL PHONE WITH LARGE TEXT (320×568 at 1, 1.3 and 2) an offer with a long name, a seven-figure price, the '
      'stars, three marks, its icons and the three answers to the contractor\'s price draws with nothing overflowing', (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      await _pump(tester, mine: true, offers: true, size: const Size(320, 568), scale: scale, rows: <ServiceApplication>[
        _offer('a', 1250000, days: 7, rating: 4.9, count: 120, fair: 4.85,
            name: 'مؤسسة الإتقان الحديث للمقاولات العامة والتشطيبات', extra: <String, dynamic>{
          'materials': 'included',
          'negotiation': 'countered',
          'rounds': <Map<String, dynamic>>[
            <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 1300000, 'at': DateTime.now().toUtc().toIso8601String()},
          ],
        }),
        _offer('b', 1400000, days: 9, rating: 4.0, count: 2, fair: 4.0, hoursAgo: 2),
      ]);
      expect(tester.takeException(), isNull, reason: 'the top at $scale');
      await tester.ensureVisible(find.byKey(const ValueKey<String>('offerFooter-api:a')));
      await _frames(tester);
      expect(tester.takeException(), isNull, reason: 'the first offer at $scale');
      expect(_in('a', find.text('الأفضل تقييمًا')), findsOneWidget, reason: 'CONTROL: the marks are drawn at $scale');
      // price talks (owner 18 Nov): the contractor's price is answered on the card, so the footer's «ردّ على السعر» is gone
      // and the card carries the three answers, which must fit too; «قبول» is the fifth icon (the owner, 7 Dec 2026).
      expect(_footer(tester, 'a').length, 4, reason: 'CONTROL: all four icons at $scale (no «مراسلة» before the hire, 8 Dec)');
      expect(_in('a', find.text('قبول السعر 1,300,000 ريال')), findsOneWidget, reason: 'CONTROL: the answers are drawn at $scale');
    }
  });

  testWidgets('THE PUBLISHER sees no map card and no «جاهز للتسعير»; a contractor keeps the readiness', (WidgetTester tester) async {
    await _pump(tester, mine: true, rows: three());
    expect(find.byKey(const ValueKey<String>('projectMapCard')), findsNothing);
    expect(find.byKey(const ValueKey<String>('projectReadinessCard')), findsNothing);
    // The publisher's own row carries the pin, and their page draws no location card.
    expect(find.byKey(const ValueKey<String>('projectSiteMapCard')), findsNothing);
    await _pump(tester, mine: false);
    expect(find.byKey(const ValueKey<String>('projectReadinessCard')), findsOneWidget);
    // A contractor whose read carries the pin (the server tells the hired one alone) gets «موقع المشروع».
    expect(find.byKey(const ValueKey<String>('projectSiteMapCard')), findsOneWidget);
  });

  testWidgets('NO OFFER EXPIRES: a seven-day offer sent on 3 Nov still carries «قبول» (the owner, 16 Nov 2026: «the offer '
      'should never expire»)', (WidgetTester tester) async {
    final ServiceApplication old = ServiceApplication.fromJson(<String, dynamic>{
      ..._offer('old', 160000).toJson(), 'apiId': 'old', 'validDays': 7, 'date': '2026-11-03T12:07:33.373Z',
    });
    await _pump(tester, mine: true, rows: <ServiceApplication>[old], offers: true);
    expect(_card('old'), findsOneWidget);
    expect(_in('old', find.text('قبول')), findsOneWidget);
    expect(find.textContaining('انتهى سريان السعر'), findsNothing);
  });

  group('«الأفضل تقييمًا» in the model', () {
    ServiceApplication q(String id, {double? fair, double? rating, int count = 0, String status = 'pending', int hoursAgo = 1}) =>
        _offer(id, 30000, rating: rating ?? (fair == null ? null : 4.0), count: fair == null && rating == null ? 0 : (count == 0 ? 3 : count),
            fair: fair, status: status, hoursAgo: hoursAgo);

    test('the order: the fair score highest first, no rating after every rated offer, a tie to the newest; the hire still '
        'first and a withdrawn offer still last', () {
      final List<ServiceApplication> rows = <ServiceApplication>[
        q('none', hoursAgo: 1), q('low', fair: 3.9, hoursAgo: 2), q('tieOld', fair: 4.2, hoursAgo: 5),
        q('tieNew', fair: 4.2, hoursAgo: 3), q('top', fair: 4.7, hoursAgo: 4),
        q('gone', fair: 4.9, status: 'withdrawn', hoursAgo: 6), q('hired', fair: 3.0, status: 'approved', hoursAgo: 7),
      ];
      expect(sortApplications(rows, QuoteSort.bestRated).map((ServiceApplication a) => a.apiId),
          <String>['hired', 'top', 'tieNew', 'tieOld', 'low', 'none', 'gone']);
      expect(QuoteSort.values.last, QuoteSort.bestRated);
      expect(QuoteSort.bestRated.label, 'الأفضل تقييمًا');
    });

    test('the summary: the rated and their best from the live offers alone; the order is drawn at two priced, two timed or '
        'two rated', () {
      final QuoteSummary s = QuoteSummary.of(<ServiceApplication>[
        q('a', fair: 4.1), q('b', fair: 4.6), q('c'), q('gone', fair: 4.9, status: 'withdrawn'),
      ]);
      expect(<Object?>[s.ratedCount, s.bestFair], <Object?>[2, 4.6]);
      ServiceApplication bare(String id, {num price = 0, int days = 0, double? fair}) => _offer(id, price,
          days: days, rating: fair == null ? null : 4.0, count: fair == null ? 0 : 3, fair: fair);
      expect(<bool>[
        QuoteSummary.of(<ServiceApplication>[bare('a', price: 1), bare('b', price: 2)]).canSort,
        QuoteSummary.of(<ServiceApplication>[bare('a', days: 3), bare('b', days: 4)]).canSort,
        QuoteSummary.of(<ServiceApplication>[bare('a', fair: 4.0), bare('b', fair: 4.1)]).canSort,
        QuoteSummary.of(<ServiceApplication>[bare('a', price: 1, days: 3, fair: 4.0), bare('b')]).canSort,
        QuoteSummary.empty.canSort,
      ], <bool>[true, true, true, false, false]);
    });

    test('the stars are read only with a count above zero and between one and five, and the fair score only with them', () {
      ServiceApplication read(Object? rating, Object? count, Object? fair) => ServiceApplication.fromJson(<String, dynamic>{
            'apiId': 'x', 'contractorName': 'م', 'message': '', 'date': '2026-11-17T10:00:00.000Z',
            'contractorRating': rating, 'contractorRatingCount': count, 'contractorFair': fair,
          });
      String of(ServiceApplication a) => '${a.contractorRating}|${a.contractorRatingCount}|${a.contractorFair}|${a.contractorRated}';
      expect(<String>[
        of(read(4.9, 20, 4.72)),
        of(read(4.9, 0, 4.72)),
        of(read(null, 20, 4.72)),
        of(read(0, 3, 2.0)),
        of(read(5.5, 3, 4.0)),
        of(read('4.9', 20, 4.72)),
        of(read(4.9, 20, null)),
      ], <String>[
        '4.9|20|4.72|true',
        'null|0|null|false',
        'null|0|null|false',
        'null|0|null|false',
        'null|0|null|false',
        'null|0|null|false',
        '4.9|20|null|true',
      ]);
    });
  });
}
