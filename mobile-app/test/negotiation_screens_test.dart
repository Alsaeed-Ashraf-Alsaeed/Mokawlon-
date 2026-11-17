// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The negotiation on projects the API answered (H5-1d), on both sides of the quote section: the
// thread drawn from the rounds each quote carries, the site-visit card deciding whose move it is
// from the viewer's own `proposedByMe`, a round answered through the seam by the quote's address,
// and a busy mark that belongs to ONE quote — every API quote carries the same empty phone, which
// the marks used to key on.
import 'dart:async';
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/project_plan_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/project_plan/plan_entry_card.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';

/// One store, every side of the quote, as each build has one — the API's shape: it negotiates and
/// tells the other party itself.
class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store({this.rows = const <ServiceApplication>[], this.mine, this.hold = false});
  final List<ServiceApplication> rows;
  final ServiceApplication? mine;
  /// A visit write that never lands, so a busy mark can be seen mid-flight.
  final bool hold;
  final List<String> rounds = <String>[];
  final List<String> visits = <String>[];
  int myQuoteReads = 0;

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next) async =>
      rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}');
  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy}) {
    visits.add('${quote.quoteKey}|${status.name}');
    return hold ? Completer<void>().future : Future<void>.value();
  }

  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    myQuoteReads++;
    return mine;
  }
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _Cubit extends UsersCubit {
  _Cubit(_Store store, this.me) : super() {
    contractorQuotes = store;
    customerQuotes = store;
    quoteNegotiation = store;
    currentUserModel = UserModel(
      name: me == _customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: me, stars: '0', wasCustomer: me == _customer,
      jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final String me;
  @override
  String get phone => me;
}

/// The customer, whose completion the server refuses, recording each re-read of the project's state (O-5).
class _Completing extends _Cubit {
  _Completing(super.store, super.me);
  int reads = 0;
  @override
  Future<bool> completeAskedServiceFromCubit({required AskedService askedService, required ServiceApplication approved}) async =>
      false;
  @override
  Future<bool> refreshMyProjectState(AskedService askedService) async {
    reads++;
    return false;
  }
}

String _hoursAgo(int h) => DateTime.now().subtract(Duration(hours: h)).toIso8601String();
String get _tomorrow => DateTime.now().add(const Duration(days: 1)).toUtc().toIso8601String();

/// The customer's own project as «طلباتي» holds it on an API build.
AskedService _ownApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });
/// The same project off the public board, as a contractor sees it: no customer.
AskedService _publicApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });

/// A quote as D11 answers it to the customer: an address, no phone, the visit relative to the viewer.
ServiceApplication _listed(String id,
        {required bool visitMine, int hoursAgo = 1, String status = 'pending', List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[]}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': status,
      'message': 'عرض $id', 'price': 40000, 'date': _hoursAgo(hoursAgo),
      'visitAt': _tomorrow, 'visitStatus': 'proposed', 'visitProposedByMe': visitMine,
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
    });

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            // What the app provides above every page; its store is this build's (Firestore's here).
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

const String _owesAnswer = 'الطرف الآخر يقترح هذا الموعد — هل يناسبك؟';
const String _waiting = 'بانتظار رد الطرف الآخر على الموعد المقترح.';

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets('THE CUSTOMER\'S API PROJECT: each quote\'s thread from the rounds it carries, and the visit card deciding whose move it is from the viewer\'s own `proposedByMe` — not from a phone the quote does not carry', (WidgetTester tester) async {
    userPhone = _customer;
    final _Store store = _Store(rows: <ServiceApplication>[
      _listed('a', visitMine: false, rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 41000, 'at': _hoursAgo(1)},
      ]),
      _listed('b', visitMine: true, hoursAgo: 2),
    ]);
    await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
    expect(find.byType(NegotiationThread), findsNWidgets(2), reason: 'the store negotiates, so every quote draws its thread');
    expect(find.text(_owesAnswer), findsOneWidget, reason: 'the contractor proposed `a`, so the customer owes the answer');
    expect(find.text(_waiting), findsOneWidget, reason: 'the customer proposed `b` — theirs to wait on, not to answer');
    expect(find.text('يناسبني'), findsOneWidget);
  });

  testWidgets('ANSWERING ONE VISIT MARKS ONLY THAT QUOTE BUSY — two API quotes share an empty phone, which the mark used to key on', (WidgetTester tester) async {
    userPhone = _customer;
    final _Store store = _Store(hold: true, rows: <ServiceApplication>[
      _listed('a', visitMine: false),
      _listed('b', visitMine: false, hoursAgo: 2),
    ]);
    await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
    expect(find.text('يناسبني'), findsNWidgets(2), reason: 'CONTROL: both quotes owe an answer');
    await tester.tap(find.text('يناسبني').first);
    await tester.pump();
    expect(store.visits, <String>['api:a|confirmed'], reason: 'the answer went to the store by the quote\'s address');
    expect(find.text('يناسبني'), findsOneWidget, reason: 'the other quote was marked busy too');
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
  });

  testWidgets('THE CONTRACTOR ACCEPTS the customer\'s counter on a public API row: the round goes through the seam by the quote\'s address, and the quote is read again', (WidgetTester tester) async {
    userPhone = _contractor;
    final ServiceApplication mine = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': 42000, 'message': 'عرض',
      'date': _hoursAgo(3), 'negotiation': 'countered',
      'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000, 'at': _hoursAgo(1)}],
    });
    final _Store store = _Store(mine: mine);
    await _pump(tester, _publicApiRow(), _Cubit(store, _contractor));
    final Finder accept = find.textContaining('أوافق على');
    expect(accept, findsOneWidget, reason: 'CONTROL: the customer\'s counter is on the table for the contractor to accept');
    await tester.ensureVisible(accept);
    await tester.tap(accept);
    for (int i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }
    expect(store.rounds, <String>['api:q-mine|contractor|accepted']);
    expect(store.myQuoteReads, 2, reason: 'the quote is read again, so the thread shows the answer');
  });

  testWidgets('THE CONTRACTOR\'S OWN QUOTE on a public API row: «عرضك قيد المراجعة» and «تعديل عرضك»; with none, «تقديم عرض سعر» '
      '(rev22, API-ONLY A-4: pinned only by the deleted Firebase tests)', (WidgetTester tester) async {
    userPhone = _contractor;
    final ServiceApplication mine = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': 42000, 'message': 'عرض', 'date': _hoursAgo(3),
    });
    await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: mine), _contractor));
    expect(find.text('عرضك قيد المراجعة'), findsOneWidget);
    expect(find.text('تعديل عرضك'), findsOneWidget);
    expect(find.text('تقديم عرض سعر'), findsNothing);
    await _pump(tester, _publicApiRow(), _Cubit(_Store(), _contractor));
    expect(find.text('تقديم عرض سعر'), findsOneWidget);
    expect(find.text('عرضك قيد المراجعة'), findsNothing);
  });

  testWidgets('THE CUSTOMER\'S COUNTER (rev22, API-ONLY O-2 and A-4): «سعر مقابل» at the offer\'s end opens the sheet, the round goes '
      'through the seam, and the sheet closes with nothing thrown — its fields were disposed while its route was still '
      'animating out, and every send ended on a red screen', (WidgetTester tester) async {
    userPhone = _customer;
    final _Store store = _Store(rows: <ServiceApplication>[_listed('q1', visitMine: true)]);
    await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
    // The icon at the offer's end (design C, the owner, 17 Nov 2026), named as the sheet it opens is.
    final Finder open = find.byKey(const ValueKey<String>('offerCounter-api:q1'));
    expect(find.descendant(of: open, matching: find.text('سعر مقابل')), findsOneWidget);
    final Finder field = find.widgetWithText(TextField, 'السعر الذي تقترحه');
    expect(field, findsNothing, reason: 'CONTROL: the sheet is not open yet');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    expect(field, findsOneWidget, reason: 'CONTROL: the sheet is open');
    await tester.enterText(field, '38000');
    await tester.tap(find.text('إرسال السعر المقابل'));
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(store.rounds, <String>['api:q1|customer|counter']);
    expect(field, findsNothing, reason: 'the sheet closed');
    expect(tester.takeException(), isNull);
  });

  testWidgets('THE TURN on the customer\'s side (rev22, API-ONLY O-3): a quote the customer countered last offers no second '
      'counter and waits on the other side; one the contractor countered last offers «ردّ على السعر»', (WidgetTester tester) async {
    userPhone = _customer;
    final _Store store = _Store(rows: <ServiceApplication>[
      _listed('qa', visitMine: true, rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 36000, 'at': _hoursAgo(1)},
      ]),
      _listed('qb', visitMine: true, hoursAgo: 2, rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 39000, 'at': _hoursAgo(1)},
      ]),
    ]);
    await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
    expect(find.text('ردّ على السعر'), findsOneWidget, reason: 'qb\'s alone');
    expect(find.text('بانتظار رد الطرف الآخر'), findsOneWidget, reason: 'qa waits on the contractor');
    expect(find.text('بانتظار ردك'), findsOneWidget, reason: 'qb waits on the customer');
  });

  testWidgets('A REJECTED QUOTE IS CLOSED on the customer\'s side (rev11\'s FR17 T-a): the round door takes a round on a pending '
      'quote only, so a rejected one offers neither «ردّ على السعر» nor «سعر مقابل», and waits on nobody', (WidgetTester tester) async {
    userPhone = _customer;
    final _Store store = _Store(rows: <ServiceApplication>[
      _listed('qa', visitMine: true, rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 39000, 'at': _hoursAgo(1)},
      ]),
      _listed('qb', visitMine: true, hoursAgo: 2, status: 'rejected', rounds: <Map<String, dynamic>>[
        <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 38000, 'at': _hoursAgo(1)},
      ]),
      _listed('qc', visitMine: true, hoursAgo: 3, status: 'rejected'),
    ]);
    await _pump(tester, _ownApiRow(), _Cubit(store, _customer));
    expect(find.byType(NegotiationThread), findsNWidgets(3), reason: 'CONTROL: all three quotes are drawn');
    expect(find.text('ردّ على السعر'), findsOneWidget, reason: 'CONTROL: the pending qa\'s alone; the rejected qb has the same counter');
    expect(find.text('بانتظار ردك'), findsOneWidget, reason: 'qa waits on the customer; the rejected qb waits on nobody');
    expect(find.text('سعر مقابل'), findsNothing, reason: 'the rejected qc has no rounds and is still closed');
  });

  testWidgets('A REJECTED QUOTE IS CLOSED on the contractor\'s side (rev11\'s FR17 T-a): the customer\'s counter on it draws no '
      '«أوافق على…», «لا أستطيع» or «اقترح سعراً آخر», where the same quote pending draws all three', (WidgetTester tester) async {
    userPhone = _contractor;
    ServiceApplication mine(String status) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': status, 'price': 42000, 'message': 'عرض',
          'date': _hoursAgo(3), 'negotiation': 'countered',
          'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000, 'at': _hoursAgo(1)}],
        });
    await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: mine('pending')), _contractor));
    expect(<int>[
      find.textContaining('أوافق على').evaluate().length,
      find.text('لا أستطيع').evaluate().length,
      find.text('اقترح سعراً آخر').evaluate().length,
      find.text('بانتظار ردك').evaluate().length,
    ], <int>[1, 1, 1, 1], reason: 'CONTROL: pending, the customer\'s counter is the contractor\'s to answer');
    final _Store rejected = _Store(mine: mine('rejected'));
    await _pump(tester, _publicApiRow(), _Cubit(rejected, _contractor));
    expect(find.textContaining('العميل يقترح'), findsOneWidget, reason: 'CONTROL: the rejected quote and its exchange are drawn (design C\'s path)');
    expect(<int>[
      find.textContaining('أوافق على').evaluate().length,
      find.text('لا أستطيع').evaluate().length,
      find.text('اقترح سعراً آخر').evaluate().length,
      find.text('بانتظار ردك').evaluate().length,
    ], <int>[0, 0, 0, 0]);
    expect(find.text('تعديل عرضك'), findsOneWidget, reason: 'the way back in is the re-file (D13, back to pending)');
    expect(rejected.rounds, isEmpty);
  });

  testWidgets('THE CONTRACTOR\'S TWO ANSWERS AT THE LARGEST TEXT SIZE (rev22\'s TURN O-1): on a 360-wide phone at 2.0, '
      '«أوافق على …» and «لا أستطيع» stack full width, each on one line inside its button and the screen, where side by side '
      'the acceptance ran 33px (72000) and 61px (7300000) past the screen; at 1.0 they stay side by side', (WidgetTester tester) async {
    // The app's own Arabic font, as complaints_intake_api_test.dart loads it: the test font draws every glyph a full square.
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
    tester.view.devicePixelRatio = 3.0;
    tester.view.physicalSize = const Size(1080, 2340);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    userPhone = _contractor;
    ServiceApplication mine(int price) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': price + 1000, 'message': 'عرض',
          'date': _hoursAgo(3), 'negotiation': 'countered',
          'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': price, 'at': _hoursAgo(1)}],
        });
    Rect paragraph(Finder text, {required String name}) {
      expect(text, findsOneWidget, reason: name);
      final RenderParagraph p = tester.renderObject<RenderParagraph>(text);
      final List<TextBox> boxes = p.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: p.text.toPlainText().length));
      expect(boxes.map((TextBox b) => b.top.round()).toSet(), hasLength(1), reason: '$name is drawn on one line');
      expect(p.didExceedMaxLines, isFalse, reason: name);
      return tester.getRect(text);
    }

    for (final (double scale, int price, bool stacked) in <(double, int, bool)>[
      (1.0, 72000, false), (2.0, 72000, true), (2.0, 7300000, true),
    ]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: mine(price)), _contractor));
      final String at = '$scale, $price';
      expect(tester.takeException(), isNull, reason: 'nothing overflows ($at)');
      final Finder acceptText = find.text('أوافق على $price ريال');
      final Finder declineText = find.text('لا أستطيع');
      final Rect accept = paragraph(acceptText, name: 'the acceptance ($at)');
      final Rect decline = paragraph(declineText, name: '«لا أستطيع» ($at)');
      final Rect acceptButton = tester.getRect(find.ancestor(of: acceptText, matching: find.byType(ElevatedButton)));
      final Rect declineButton = tester.getRect(find.ancestor(of: declineText, matching: find.byType(OutlinedButton)));
      for (final (String name, Rect label, Rect button) in <(String, Rect, Rect)>[
        ('the acceptance', accept, acceptButton), ('«لا أستطيع»', decline, declineButton),
      ]) {
        expect(<bool>[label.left >= button.left - 0.5, label.right <= button.right + 0.5, button.left >= 0, button.right <= 360],
            <bool>[true, true, true, true], reason: '$name inside its button and the screen ($at): $label in $button');
      }
      // Centres, not tops: the two buttons are not one height (38.h against Material's 40 at the least), and a row centres them.
      if (stacked) {
        expect(acceptButton.bottom <= declineButton.top, isTrue, reason: 'stacked, the acceptance first ($at): $acceptButton over $declineButton');
      } else {
        expect((acceptButton.center.dy - declineButton.center.dy).abs() < 0.5, isTrue,
            reason: 'CONTROL: side by side ($at): $acceptButton beside $declineButton');
      }
      if (stacked) {
        expect(<double>[acceptButton.width, declineButton.width], <double>[declineButton.width, acceptButton.width],
            reason: 'each full width ($at)');
      }
    }
  });

  // main2's WRAP-SET: on the site a poster's long unbroken run (a pasted link in a note) widened its page. The
  // thread's note sits in an Expanded column; its heading row (who, the number, the days) has no Flexible, so it is
  // checked at the largest number and the longest duration as well.
  testWidgets('WRAP-SET: A ROUND\'S NOTE OF A 120-LETTER RUN WITH NO SPACE breaks to the thread, and its heading with the largest number and duration fits, at 1.0 and 2.0, in the section\'s 304 at 360',
      (WidgetTester tester) async {
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
    final String run = 'https://example.com/${'a' * 100}';
    expect(run.length, 120);
    QuoteRound round(RoundBy by, String note) => QuoteRound(
        by: by, kind: RoundKind.counter, price: 7300000, durationDays: kMaxQuoteDurationDays, note: note, at: '2026-09-09 10:00:00.000000');
    final ServiceApplication quote = ServiceApplication(
      contractorPhone: _contractor, contractorName: 'مقاول', contractorImageUrl: '', message: 'عرضي',
      date: '2026-09-09 01:00:00.000000', status: ServiceApplicationStatus.pending, price: 7300000,
      rounds: <QuoteRound>[round(RoundBy.customer, 'للتواصل $run'), round(RoundBy.contractor, run)],
    );
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final double scale in <double>[1.0, 2.0]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(body: SingleChildScrollView(child: Center(child: SizedBox(
              width: 304,
              child: NegotiationThread(application: quote, viewerIsCustomer: true),
            )))),
          ),
        ),
      ));
      await tester.pump();
      expect(tester.takeException(), isNull, reason: 'at $scale');
      final Rect box = tester.getRect(find.byType(NegotiationThread));
      final List<RenderParagraph> drawn = tester.renderObjectList<RenderParagraph>(find.byType(RichText)).toList();
      expect(drawn.where((RenderParagraph p) => p.text.toPlainText().contains('aaaa')), hasLength(2), reason: 'at $scale: both notes are drawn');
      for (final RenderParagraph p in drawn) {
        final Rect r = p.localToGlobal(Offset.zero) & p.size;
        final String what = p.text.toPlainText();
        expect(r.left, greaterThanOrEqualTo(box.left - 0.5), reason: 'at $scale: «${what.length > 12 ? what.substring(0, 12) : what}» starts inside the thread');
        expect(r.right, lessThanOrEqualTo(box.right + 0.5), reason: 'at $scale: «${what.length > 12 ? what.substring(0, 12) : what}» ends inside the thread');
      }
    }
  });

  testWidgets('THE TWO ANSWERS MEASURE EACH LABEL: a short acceptance still stacks when «لا أستطيع» alone outgrows its third, '
      'and a long one stacks when it alone outgrows its two thirds (on the app\'s font, 304 wide, the section\'s width at 360)',
      (WidgetTester tester) async {
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
    tester.view.devicePixelRatio = 3.0;
    tester.view.physicalSize = const Size(1080, 2340);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    const String short = 'أوافق';
    const String long = 'أوافق على 7300000 ريال شاملة الضريبة والتوريد';
    Future<bool> stacked(double scale, String label) async {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: Center(
                child: SizedBox(
                  width: 304,
                  child: CounterAnswers(acceptLabel: label, busy: false, onDecline: () {}, onAccept: () {}),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.pump();
      expect(tester.takeException(), isNull, reason: '$scale, $label');
      final Rect accept = tester.getRect(find.byType(ElevatedButton));
      final Rect decline = tester.getRect(find.byType(OutlinedButton));
      return accept.bottom <= decline.top;
    }

    expect(await stacked(1.0, short), isFalse, reason: 'CONTROL: both fit at 1.0, side by side');
    expect(await stacked(2.0, short), isTrue, reason: 'only «لا أستطيع» outgrows its share at 2.0: the short acceptance fits its two thirds');
    expect(await stacked(1.0, long), isTrue, reason: 'only the long acceptance outgrows its share at 1.0: «لا أستطيع» fits its third');
  });

  testWidgets('A PROJECT THE SERVER MAY HAVE COMPLETED ITSELF (rev22, API-ONLY O-5): the customer\'s page reads its state '
      'again after a refused completion, and on the return from the plan page, where its last stage may have been paid',
      (WidgetTester tester) async {
    userPhone = _customer;
    final ServiceApplication hired = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorId': 'c-q1', 'contractorName': 'مقاول q1', 'contractorPhone': '', 'status': 'approved',
      'message': 'عرض q1', 'price': 40000, 'date': _hoursAgo(2),
    });
    final AskedService row = AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'inProgress', 'isOpen': false, 'services': <String>['سباكة'],
    });
    final _Completing cubit = _Completing(_Store(rows: <ServiceApplication>[hired]), _customer);
    await _pump(tester, row, cubit);
    expect(cubit.reads, 0, reason: 'nothing read before either moment');

    await tester.ensureVisible(find.text('تم إنجاز المشروع'));
    await tester.tap(find.text('تم إنجاز المشروع'));
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('نعم، اكتمل'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(cubit.reads, 1, reason: 'after the refused completion');

    await tester.ensureVisible(find.byType(PlanEntryCard));
    await tester.tap(find.byType(PlanEntryCard));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.byType(ProjectPlanPage), findsOneWidget, reason: 'the plan page opened, or the return proves nothing');
    expect(cubit.reads, 1, reason: 'not read on the way in');
    tester.state<NavigatorState>(find.byType(Navigator).first).pop();
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(cubit.reads, 2, reason: 'on the return from the plan page');
  });

  test('FIRESTORE ANSWERS "whose proposal" from the proposer\'s phone; the API\'s flag wins where it was given (API)', () {
    final ServiceApplication fromApi = ServiceApplication.fromJson(<String, dynamic>{'visitProposedBy': _customer, 'visitProposedByMe': false});
    expect(fromApi.visitIsMine(_customer), isFalse, reason: 'the server\'s answer for this viewer beats a phone comparison');
  });
}
