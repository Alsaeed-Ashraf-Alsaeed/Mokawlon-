// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي» (offrw B2, push 4a, plan §13.1 item 13, cases CO43, RR10; APP-OFFERS-OWED, APP-OFFERS-REREAD-FIRSTPAGE):
//  * the card of a PENDING offer on an OPEN project whose price or period is still owed says «حدد السعر بعد المعاينة» in amber (an
//    offer with only a length states its days and owes nothing); nothing for a priced and dated offer, a decided one, or a
//    project that is shut; the line is a reminder, not a second door: the card opens the offer as it always did;
//  * a push heard on the page reads the list again from its FIRST page (the paging's place moves under a list: a read of only the
//    pages already loaded would skip or repeat rows), and the next page asked for is the second again.
// Every word expected is written out here.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/widgets/quotes/offer_updates.dart' show OfferUpdate, OfferUpdateTone, kOfferOwedDatesLine, kOfferOwedLine, offerOwedUpdate;
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';

const String _priceLine = 'حدد السعر بعد المعاينة';
const String _datesLine = 'حدد مواعيد التنفيذ بعد المعاينة';

/// One row as D19 answers it, over the project [n].
PageRow _row(int n,
        {String status = 'pending', String chip = 'open', num price = 42000, String starts = '2026-12-01', String ends = '2026-12-31', int days = 31}) =>
    PageRow(id: 'q-$n', data: <String, dynamic>{
      'contractorPhone': _me, 'contractorName': 'مقاول', 'status': status, 'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'price': price,
      'projectApiId': '01a0c1d2-0000-7000-8000-${n.toString().padLeft(12, '0')}', 'date': '2026-11-10T08:00:00.000Z',
      'projectSummary': 'مشروع رقم $n', 'chip': chip, 'lostToHire': false, 'durationDays': days,
      if (starts.isNotEmpty) 'startsOn': starts,
      if (ends.isNotEmpty) 'endsOn': ends,
    });

/// The list the way the API pages it: [pages] pages, each asked in turn, a first page again on `reset`.
class _Quotes implements ContractorQuotes {
  _Quotes(this.pages);
  final List<List<PageRow>> pages;

  /// What was asked and served: «reset:1», «more:2» …
  final List<String> asked = <String>[];
  int _next = 0;

  @override
  Future<QueryPage> fetchMyOffers(
      {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async {
    if (reset) _next = 0;
    if (_next >= pages.length) return QueryPage.end;
    final int page = _next++;
    asked.add('${reset ? 'reset' : 'more'}:${page + 1}');
    return OffersPage(pages[page], exhausted: _next >= pages.length);
  }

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

Future<void> _frames(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<_Contractor> _open(WidgetTester tester, _Quotes quotes, {double width = 412, double text = 1, double height = 915}) async {
  tester.view
    ..physicalSize = Size(width * 2.625, height * 2.625)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Contractor users = _Contractor(quotes);
  addTearDown(users.close);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext c, Widget? child) =>
          MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(text)), child: child!),
      home: BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage()),
    ),
  ));
  await _frames(tester);
  return users;
}

Finder _owed(int n) => find.byKey(ValueKey<String>('offerUpdate:api:01a0c1d2-0000-7000-8000-${n.toString().padLeft(12, '0')}:owed'));

void main() {
  setUp(() {
    userPhone = _me;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('«حدد السعر بعد المعاينة»: the rule itself (offerOwedUpdate)', () {
    ServiceApplication offer(String status, {num price = 0}) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-1', 'contractorPhone': _me, 'status': status, 'price': price, 'message': 'عرض', 'date': '2026-11-10T08:00:00.000Z',
        });

    test('a pending offer with no price on an open project owes the line, in the plan\'s words', () {
      final OfferUpdate? due = offerOwedUpdate(offer('pending'), projectOpen: true);
      expect(due, isNotNull);
      expect(due!.title, 'حدد السعر بعد المعاينة');
      expect(due.title, kOfferOwedLine);
      expect(due.tone, OfferUpdateTone.owed);
    });

    test('B-L-1: the line names the door that is owed: the price (alone or with the period) says «حدد السعر», only the period says «حدد مواعيد التنفيذ»', () {
      ServiceApplication priced({required bool dated, num price = 42000}) => ServiceApplication.fromJson(<String, dynamic>{
            'apiId': 'q-1', 'contractorPhone': _me, 'status': 'pending', 'price': price, 'message': 'عرض', 'date': '2026-11-10T08:00:00.000Z',
            if (dated) ...<String, dynamic>{'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'durationDays': 31},
          });
      expect(offerOwedUpdate(priced(dated: false, price: 0), projectOpen: true)!.title, 'حدد السعر بعد المعاينة', reason: 'the price and the period');
      expect(offerOwedUpdate(priced(dated: true, price: 0), projectOpen: true)!.title, 'حدد السعر بعد المعاينة', reason: 'the price alone');
      final OfferUpdate? periodOnly = offerOwedUpdate(priced(dated: false), projectOpen: true);
      expect(periodOnly!.title, 'حدد مواعيد التنفيذ بعد المعاينة', reason: 'the period alone: the button, the sheet and the notice all say «حدد مواعيد التنفيذ»');
      expect(periodOnly.title, kOfferOwedDatesLine);
      expect(kOfferOwedDatesLine, isNot(kOfferOwedLine));
      expect(periodOnly.tone, OfferUpdateTone.owed, reason: 'still the contractor\'s move, in amber');
    });

    test('a DECIDED offer owes nothing even over an open project: hired, refused or withdrawn', () {
      for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
        expect(offerOwedUpdate(offer(status), projectOpen: true), isNull, reason: status);
      }
    });

    test('a shut project owes nothing, a priced and dated offer owes nothing', () {
      expect(offerOwedUpdate(offer('pending'), projectOpen: false), isNull);
      final ServiceApplication whole = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q-1', 'contractorPhone': _me, 'status': 'pending', 'price': 42000, 'message': 'عرض', 'date': '2026-11-10T08:00:00.000Z',
        'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'durationDays': 31,
      });
      expect(offerOwedUpdate(whole, projectOpen: true), isNull);
    });
  });

  group('«حدد السعر بعد المعاينة» on the card (APP-OFFERS-OWED, CO43)', () {
    testWidgets('a waiting offer of an open project with no price says it, and one with no period says the period (B-L-1)', (WidgetTester tester) async {
      await _open(tester, _Quotes(<List<PageRow>>[
        <PageRow>[
          _row(1, price: 0),
          _row(2, starts: '', ends: '', days: 0),
        ],
      ]));
      expect(find.text('مشروع رقم 1'), findsOneWidget, reason: 'CONTROL: the cards are drawn');
      expect(find.text('مشروع رقم 2'), findsOneWidget);
      expect(_owed(1), findsOneWidget);
      expect(_owed(2), findsOneWidget);
      expect(find.descendant(of: _owed(1), matching: find.text(_priceLine)), findsOneWidget, reason: 'no price: «حدد السعر»');
      expect(find.descendant(of: _owed(2), matching: find.text(_datesLine)), findsOneWidget, reason: 'priced, no period: «حدد مواعيد التنفيذ»');
      expect(find.text(_priceLine), findsOneWidget);
      expect(find.text(_datesLine), findsOneWidget);
    });

    testWidgets('an offer with only a LENGTH (before the period existed) states its days and owes nothing: its dates are optional and its '
        'button is on its page', (WidgetTester tester) async {
      await _open(tester, _Quotes(<List<PageRow>>[
        <PageRow>[_row(1, starts: '', ends: '', days: 30)],
      ]));
      expect(find.text('مشروع رقم 1'), findsOneWidget, reason: 'CONTROL: the card is drawn');
      expect(_owed(1), findsNothing);
      expect(find.text(_priceLine), findsNothing);
    });

    testWidgets('a priced and dated offer says nothing; neither does a decided one, nor one on a project that is shut',
        (WidgetTester tester) async {
      await _open(tester, _Quotes(<List<PageRow>>[
        <PageRow>[
          _row(1),
          _row(2, price: 0, status: 'approved', chip: 'accepted'),
          _row(3, price: 0, status: 'withdrawn', chip: 'withdrawn'),
          _row(4, price: 0, status: 'rejected', chip: 'notAccepted'),
          _row(5, price: 0, chip: 'closed'),
        ],
      ]), height: 4000);
      for (final int n in <int>[1, 2, 3, 4, 5]) {
        expect(find.text('مشروع رقم $n'), findsOneWidget, reason: 'CONTROL: card $n is drawn');
        expect(_owed(n), findsNothing, reason: 'card $n owes nothing the contractor can do');
      }
      expect(find.text(_priceLine), findsNothing);
    });

    testWidgets('the line is a reminder, not a door: no button of its own, and the card keeps its border in the amber of a move owed',
        (WidgetTester tester) async {
      await _open(tester, _Quotes(<List<PageRow>>[
        <PageRow>[_row(1, price: 0)],
      ]));
      expect(find.descendant(of: _owed(1), matching: find.byType(ElevatedButton)), findsNothing);
      expect(find.descendant(of: _owed(1), matching: find.byType(TextButton)), findsNothing);
      expect(find.descendant(of: _owed(1), matching: find.byType(InkWell)), findsNothing);
      final Container card = tester.widgetList<Container>(find.ancestor(of: _owed(1), matching: find.byType(Container))).firstWhere(
          (Container c) => c.decoration is BoxDecoration && (c.decoration! as BoxDecoration).border != null &&
              (c.decoration! as BoxDecoration).borderRadius != null && c.padding != null);
      expect(((card.decoration! as BoxDecoration).border! as Border).top.color, const Color(0xFFB07A05), reason: 'amber: it is the thing to do next');
    });

    for (final double text in <double>[1.0, 1.3]) {
      for (final double width in <double>[320, 360]) {
        testWidgets('THE LINE FITS at width ${width.toInt()} and text ×$text', (WidgetTester tester) async {
          await _open(tester, _Quotes(<List<PageRow>>[
            <PageRow>[_row(1, price: 0), _row(2, starts: '', ends: '', days: 0)],
          ]), width: width, text: text);
          expect(_owed(1), findsOneWidget);
          expect(_owed(2), findsOneWidget);
          expect(tester.takeException(), isNull, reason: 'no overflow');
          for (final int n in <int>[1, 2]) {
            final Rect r = tester.getRect(_owed(n));
            expect(r.left >= -0.5 && r.right <= width + 0.5, isTrue, reason: 'inside the screen');
          }
        });
      }
    }
  });

  group('a push on «عروضي» reads it again from its FIRST page (APP-OFFERS-REREAD-FIRSTPAGE, RR10)', () {
    List<List<PageRow>> three() => <List<PageRow>>[
          <PageRow>[for (int i = 1; i <= 7; i++) _row(i)],
          <PageRow>[for (int i = 8; i <= 14; i++) _row(i)],
          <PageRow>[for (int i = 15; i <= 21; i++) _row(i)],
        ];

    Future<void> scrollToEnd(WidgetTester tester) async {
      // Back to the top first: a list already at its end gives no scroll to hear.
      await tester.drag(find.byType(Scrollable).last, const Offset(0, 20000));
      await _frames(tester, 3);
      for (int i = 0; i < 40; i++) {
        await tester.drag(find.byType(Scrollable).last, const Offset(0, -1200));
        await _frames(tester, 3);
      }
    }

    testWidgets('three pages loaded, a push: the list is page one again, and the next page asked is the second', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(three());
      final _Contractor users = await _open(tester, quotes);
      expect(quotes.asked, <String>['reset:1'], reason: 'CONTROL: the first page on open');
      await scrollToEnd(tester);
      expect(quotes.asked, <String>['reset:1', 'more:2', 'more:3'], reason: 'CONTROL: the pages one after another');
      expect(users.myOffers.length, 21, reason: 'CONTROL: all three pages are in the list');

      ShownPageNudge.pushHeard();
      await _frames(tester, 12);
      expect(quotes.asked.sublist(3), <String>['reset:1'], reason: 'the push read the FIRST page again, once');
      expect(users.myOffers.length, 7, reason: 'the list is page one again, not the three pages read over');
      expect(users.myOffers.first.application.projectSummary, 'مشروع رقم 1');

      await scrollToEnd(tester);
      expect(quotes.asked.sublist(4), <String>['more:2', 'more:3'], reason: 'the place began again: page two next, then three');
      expect(users.myOffers.length, 21, reason: 'no row twice, none skipped');
      expect(<String>{for (final MyOffer o in users.myOffers) o.key}.length, 21);
    });

    testWidgets('a push while a page is still being read does not read twice', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(three());
      await _open(tester, quotes);
      ShownPageNudge.pushHeard();
      ShownPageNudge.pushHeard();
      await _frames(tester, 12);
      expect(quotes.asked.where((String a) => a.startsWith('reset')).length, 2, reason: 'the first read on open, and ONE more for the two pushes');
    });
  });
}
