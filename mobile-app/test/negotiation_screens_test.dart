// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import 'package:real_state/data/api/milestones_api.dart' show MilestoneStore;
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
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
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
          {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async =>
      rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}');
  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy}) {
    visits.add('${quote.quoteKey}|${status.name}');
    return hold ? Completer<void>().future : Future<void>.value();
  }

  /// D18: the one quote, read from the same rows as the list (offrw B6b).
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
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

/// A-a (owner 19 Nov): the hire's page as its chat answers it, for a contractor who can no longer answer (Q2's (a): left or
/// suspended): the card's «تم إنجاز المشروع» then finishes the project alone (D6), the one way it still does.
class _GonePlans implements MilestoneStore {
  final List<String> pages = <String>[];
  @override
  Future<ProjectMilestones> page(String chatId) async {
    pages.add(chatId);
    return const ProjectMilestones(requestId: _p1, role: ProjectRole.customer, hire: ProjectHire.hired, otherGone: true);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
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

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit, {MilestoneStore? milestones}) async {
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
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row, milestones: milestones))),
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
    // price talks (owner 18 Nov): the acceptance says «قبول السعر X ريال» now, one of three answers.
    final Finder accept = find.text('قبول السعر 38,000 ريال');
    expect(accept, findsOneWidget, reason: 'CONTROL: the customer\'s counter is on the table for the contractor to accept');
    await tester.ensureVisible(accept);
    await tester.tap(accept);
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    // Every acceptance goes through its sheet, with the message it may carry (offrw B2): nothing filed before it is answered.
    expect(store.rounds, isEmpty);
    await tester.tap(find.byKey(const ValueKey<String>('priceSheetSend')));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(store.rounds, <String>['api:q-mine|contractor|accepted']);
    expect(store.myQuoteReads, 2, reason: 'the quote is read again, so the thread shows the answer');
  });

  testWidgets('THE CONTRACTOR\'S OWN QUOTE on a public API row: «عرضك قيد المراجعة» and no door to send or edit it (an offer is sent '
      'once: the owner, 23 Nov 2026); with none, «تقديم عرض سعر» (rev22, API-ONLY A-4: pinned only by the deleted Firebase tests)',
      (WidgetTester tester) async {
    userPhone = _contractor;
    final ServiceApplication mine = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': 'pending', 'price': 42000, 'message': 'عرض', 'date': _hoursAgo(3),
    });
    await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: mine), _contractor));
    expect(find.text('عرضك قيد المراجعة'), findsOneWidget);
    expect(find.text('تعديل عرضك'), findsNothing);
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
    // price talks (owner 18 Nov): the sheet is «سعر جديد», its price «السعر الجديد», and a message is required with it.
    final Finder field = find.widgetWithText(TextField, 'السعر الجديد');
    expect(field, findsNothing, reason: 'CONTROL: the sheet is not open yet');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    expect(field, findsOneWidget, reason: 'CONTROL: the sheet is open');
    await tester.enterText(field, '38000');
    await tester.enterText(find.widgetWithText(TextField, 'رسالتك'), 'هذا ما تسمح به ميزانيتي');
    await tester.tap(find.text('إرسال السعر'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    // A new price is confirmed once, in words, before it goes (LD-2).
    expect(store.rounds, isEmpty);
    await tester.tap(find.byKey(const ValueKey<String>('priceConfirmSend')));
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(store.rounds, <String>['api:q1|customer|counter']);
    expect(field, findsNothing, reason: 'the sheet closed');
    expect(tester.takeException(), isNull);
  });

  testWidgets('THE TURN on the customer\'s side (rev22, API-ONLY O-3): a quote the customer countered last offers no second '
      'counter and waits on the other side; one the contractor countered last offers its three answers', (WidgetTester tester) async {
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
    // price talks (owner 18 Nov): the contractor's price is answered on the card — «قبول السعر», «رفض السعر», «سعر آخر» —
    // where «ردّ على السعر» stood in the offer's footer.
    expect(find.text('سعر آخر'), findsOneWidget, reason: 'qb\'s alone');
    expect(find.text('قبول السعر 39,000 ريال'), findsOneWidget, reason: 'qb\'s alone');
    expect(find.text('ردّ على السعر'), findsNothing);
    // price talks (owner 18 Nov): the moves read as sentences, the card's words («اقترح العميل …», «اقترحتَ …», «بانتظار رد المقاول»).
    expect(find.text('بانتظار رد المقاول'), findsOneWidget, reason: 'qa waits on the contractor');
    expect(find.text('بانتظار ردك'), findsOneWidget, reason: 'qb waits on the customer');
  });

  testWidgets('A REJECTED QUOTE IS CLOSED on the customer\'s side (rev11\'s FR17 T-a): the round door takes a round on a pending '
      'quote only, so a rejected one offers neither «سعر آخر» nor «سعر مقابل», and waits on nobody', (WidgetTester tester) async {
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
    // price talks (owner 18 Nov): the answers are on the card, «سعر آخر» among them.
    expect(find.text('سعر آخر'), findsOneWidget, reason: 'CONTROL: the pending qa\'s alone; the rejected qb has the same counter');
    expect(find.text('بانتظار ردك'), findsOneWidget, reason: 'qa waits on the customer; the rejected qb waits on nobody');
    expect(find.text('سعر مقابل'), findsNothing, reason: 'the rejected qc has no rounds and is still closed');
  });

  testWidgets('A REJECTED QUOTE IS CLOSED on the contractor\'s side (rev11\'s FR17 T-a): the customer\'s counter on it draws no '
      '«قبول السعر…», «رفض السعر» or «سعر آخر», where the same quote pending draws all three', (WidgetTester tester) async {
    userPhone = _contractor;
    ServiceApplication mine(String status) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-mine', 'contractorPhone': _contractor, 'status': status, 'price': 42000, 'message': 'عرض',
          'date': _hoursAgo(3), 'negotiation': 'countered',
          'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000, 'at': _hoursAgo(1)}],
        });
    await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: mine('pending')), _contractor));
    // price talks (owner 18 Nov): the three answers' words.
    expect(<int>[
      find.textContaining('قبول السعر').evaluate().length,
      find.text('رفض السعر').evaluate().length,
      find.text('سعر آخر').evaluate().length,
      find.text('بانتظار ردك').evaluate().length,
    ], <int>[1, 1, 1, 1], reason: 'CONTROL: pending, the customer\'s counter is the contractor\'s to answer');
    final _Store rejected = _Store(mine: mine('rejected'));
    await _pump(tester, _publicApiRow(), _Cubit(rejected, _contractor));
    // price talks (owner 18 Nov): the moves read as sentences, the card's words («اقترح العميل …», «اقترحتَ …», «بانتظار رد المقاول»).
    expect(find.textContaining('اقترح العميل'), findsOneWidget, reason: 'CONTROL: the rejected quote and its exchange are drawn (design C\'s path)');
    expect(<int>[
      find.textContaining('قبول السعر').evaluate().length,
      find.text('رفض السعر').evaluate().length,
      find.text('سعر آخر').evaluate().length,
      find.text('بانتظار ردك').evaluate().length,
    ], <int>[0, 0, 0, 0]);
    // 0510 (the owner, 23 Nov 2026): a refused quote is closed for good — no way back in, and the lock says why.
    expect(find.text('تعديل عرضك'), findsNothing, reason: 'a refused quote is not edited or sent again');
    expect(find.text('رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع'), findsOneWidget);
    expect(rejected.rounds, isEmpty);
  });

  // price talks (owner 18 Nov): three answers where two stood — «قبول السعر X ريال» full width first, «رفض السعر» and «سعر آخر»
  // under it — measured as the two were (rev22's TURN O-1).
  testWidgets('THE CONTRACTOR\'S THREE ANSWERS AT THE LARGEST TEXT SIZE: on a 360-wide phone at 2.0, nothing overflows and every '
      'label is inside its button and the screen, at 72000 and at 7300000; the acceptance is first; at 1.0 «رفض السعر» and '
      '«سعر آخر» stand side by side', (WidgetTester tester) async {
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
          'rounds': <Map<String, dynamic>>[
            <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': price, 'note': 'ميزانيتي', 'at': _hoursAgo(1)},
          ],
        });

    for (final (double scale, int price, String words) in <(double, int, String)>[
      (1.0, 72000, 'قبول السعر 72,000 ريال'), (2.0, 72000, 'قبول السعر 72,000 ريال'), (2.0, 7300000, 'قبول السعر 7,300,000 ريال'),
    ]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      await _pump(tester, _publicApiRow(), _Cubit(_Store(mine: mine(price)), _contractor));
      final String at = '$scale, $price';
      expect(tester.takeException(), isNull, reason: 'nothing overflows ($at)');
      final Map<String, (Finder, Finder)> answers = <String, (Finder, Finder)>{
        'the acceptance': (find.text(words), find.byKey(const ValueKey<String>('priceAccept'))),
        '«رفض السعر»': (find.text('رفض السعر'), find.byKey(const ValueKey<String>('priceDecline'))),
        '«سعر آخر»': (find.text('سعر آخر'), find.byKey(const ValueKey<String>('priceCounter'))),
      };
      final Map<String, Rect> buttons = <String, Rect>{};
      for (final MapEntry<String, (Finder, Finder)> e in answers.entries) {
        expect(e.value.$1, findsOneWidget, reason: '${e.key} ($at)');
        final RenderParagraph p = tester.renderObject<RenderParagraph>(e.value.$1);
        expect(p.didExceedMaxLines, isFalse, reason: '${e.key} ($at)');
        final Rect label = tester.getRect(e.value.$1);
        final Rect button = tester.getRect(e.value.$2);
        buttons[e.key] = button;
        expect(<bool>[label.left >= button.left - 0.5, label.right <= button.right + 0.5, button.left >= 0, button.right <= 360],
            <bool>[true, true, true, true], reason: '${e.key} inside its button and the screen ($at): $label in $button');
      }
      final Rect accept = buttons['the acceptance']!, decline = buttons['«رفض السعر»']!, counter = buttons['«سعر آخر»']!;
      expect(accept.bottom <= decline.top && accept.bottom <= counter.top, isTrue, reason: 'the acceptance first ($at)');
      if (scale == 1.0) {
        expect((decline.center.dy - counter.center.dy).abs() < 0.5, isTrue, reason: 'CONTROL: side by side ($at)');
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
        // Through the paint transform: a mirrored icon (swap_horiz, send_outlined match the text direction under RTL) has its
      // origin on its far side, so origin & size points the wrong way (price talks, owner 18 Nov: the moves carry icons).
      final Rect r = MatrixUtils.transformRect(p.getTransformTo(null), Offset.zero & p.size);
        final String what = p.text.toPlainText();
        expect(r.left, greaterThanOrEqualTo(box.left - 0.5), reason: 'at $scale: «${what.length > 12 ? what.substring(0, 12) : what}» starts inside the thread');
        expect(r.right, lessThanOrEqualTo(box.right + 0.5), reason: 'at $scale: «${what.length > 12 ? what.substring(0, 12) : what}» ends inside the thread');
      }
    }
  });

  // price talks (owner 18 Nov): the two answers under the acceptance are measured as the two answers were.
  testWidgets('THE ANSWERS MEASURE EACH LABEL: «رفض السعر» and «سعر آخر» stand side by side where each fits its half, and '
      'stack full width under the acceptance where one does not (on the app\'s font)', (WidgetTester tester) async {
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
    tester.view.devicePixelRatio = 3.0;
    tester.view.physicalSize = const Size(1080, 2340);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    Future<bool> stacked(double scale, double width) async {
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
                  width: width,
                  child: CounterAnswers(
                      acceptLabel: 'قبول السعر 38,000 ريال', busy: false, onDecline: () {}, onAccept: () {}, onCounter: () {}),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.pump();
      expect(tester.takeException(), isNull, reason: '$scale, $width');
      final Rect accept = tester.getRect(find.byType(ElevatedButton));
      final Rect decline = tester.getRect(find.byKey(const ValueKey<String>('priceDecline')));
      final Rect counter = tester.getRect(find.byKey(const ValueKey<String>('priceCounter')));
      expect(accept.bottom <= decline.top, isTrue, reason: 'the acceptance first ($scale, $width)');
      return decline.bottom <= counter.top;
    }

    expect(await stacked(1.0, 304), isFalse, reason: 'CONTROL: both fit their halves at 1.0, side by side');
    expect(await stacked(1.0, 150), isTrue, reason: 'too narrow for either: stacked');
    expect(await stacked(3.0, 304), isTrue, reason: 'too large a text for either: stacked');
  });

  testWidgets('A PROJECT THE SERVER MAY HAVE COMPLETED ITSELF (rev22, API-ONLY O-5): the customer\'s page reads its state '
      'again after a refused completion; the plan page, whose last stage\'s payment completed it, is not offered (retired: the '
      'milestones replace it, owner 18 Nov 2026)',
      (WidgetTester tester) async {
    userPhone = _customer;
    final ServiceApplication hired = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorId': 'c-q1', 'contractorName': 'مقاول q1', 'contractorPhone': '', 'status': 'approved',
      'message': 'عرض q1', 'price': 40000, 'date': _hoursAgo(2),
    });
    // A-a (owner 19 Nov): the project's own completion (D6) is the card's state 4 alone, a contractor who can no longer
    // answer: the row names the hire's chat (as D10 does), whose page says so.
    final AskedService row = AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'inProgress', 'isOpen': false, 'services': <String>['سباكة'], 'hireChatId': 'chat-1',
    });
    final _Completing cubit = _Completing(_Store(rows: <ServiceApplication>[hired]), _customer);
    final _GonePlans plans = _GonePlans();
    await _pump(tester, row, cubit, milestones: plans);
    expect(cubit.reads, 0, reason: 'nothing read before either moment');
    expect(plans.pages, <String>['chat-1'], reason: 'A-a: where the hire\'s close stands, read from its chat');

    await tester.ensureVisible(find.text('تم إنجاز المشروع'));
    await tester.tap(find.text('تم إنجاز المشروع'));
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('نعم، اكتمل'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(cubit.reads, 1, reason: 'after the refused completion');
    expect(find.byType(PlanEntryCard), findsNothing, reason: 'the old plan\'s door, retired');
  });

  test('FIRESTORE ANSWERS "whose proposal" from the proposer\'s phone; the API\'s flag wins where it was given (API)', () {
    final ServiceApplication fromApi = ServiceApplication.fromJson(<String, dynamic>{'visitProposedBy': _customer, 'visitProposedByMe': false});
    expect(fromApi.visitIsMine(_customer), isFalse, reason: 'the server\'s answer for this viewer beats a phone comparison');
  });
}
