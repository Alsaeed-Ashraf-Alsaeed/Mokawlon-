// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The doors that have no sheet to close — the contractor's withdrawal, the customer's hire and refusal of an offer, and the visit's
// answer — when they are REFUSED or never answer (offrw B2, push 4a; plan §13.1 items 6, 7; APP-RE, APP-FAIL-TIMEOUT): every 409
// reason says its sentence and the page reads ONCE; a 429 says its sentence and reads NOTHING, and nothing presses the button for
// the person; no answer reads BEFORE it speaks. The round doors are in offer_refusals_test, the first send in
// offer_refusals_first_send_test.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/hire_sheet.dart' show kHireOfferMovedLine;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';

class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store(this.server);
  final Map<String, dynamic> server;
  int reads = 0, attempts = 0;
  ApiException? refusal;
  bool landThenSilent = false;
  void Function()? onRead;

  ServiceApplication _copy() => ServiceApplication.fromJson(jsonDecode(jsonEncode(server)) as Map<String, dynamic>);

  /// One door: refused, or landed (its [effect] written into the server's offer), and then perhaps never answered.
  void _door(void Function() effect) {
    attempts++;
    if (refusal != null) throw refusal!;
    effect();
    if (landThenSilent) throw const ApiException(0, 'network');
  }

  @override
  Future<void> withdrawOffer(MyOffer offer) async => _door(() => server['status'] = 'withdrawn');
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async =>
      _door(() => server['status'] = 'approved');
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async => _door(() => server['status'] = 'rejected');
  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async =>
      _door(() {
        server['visitStatus'] = status.name;
        server['visitAt'] = visitAt;
      });
  /// D18: the one quote, as the list brings it (offrw B6b). Counted as `oneReads`, not as the page's `reads`.
  int oneReads = 0;
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async {
    oneReads++;
    return _copy();
  }

  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    reads++;
    onRead?.call();
    return QuotesOnPage(<ServiceApplication>[_copy()]);
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    onRead?.call();
    return _copy();
  }

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
          {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {}
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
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
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
}

String _hoursAgo(int h) => DateTime.now().subtract(Duration(hours: h)).toIso8601String();

/// A visit the OTHER side proposed, a day ahead.
Map<String, dynamic> _offer({required bool asCustomer, bool visitWaits = false}) => <String, dynamic>{
      if (asCustomer) ...<String, dynamic>{'apiId': 'q1', 'contractorId': 'c-q1', 'contractorName': 'مقاول q1', 'contractorPhone': ''}
      else ...<String, dynamic>{'apiId': 'q-mine', 'contractorPhone': _contractor},
      'status': 'pending', 'message': 'عرض', 'price': 40000, 'filedPrice': 40000, 'date': _hoursAgo(5), 'negotiation': 'none',
      'rounds': <Map<String, dynamic>>[], 'priceMode': 'total',
      if (visitWaits) ...<String, dynamic>{
        'visitStatus': 'proposed', 'visitAt': DateTime.now().add(const Duration(days: 1)).toUtc().toIso8601String(),
        'visitProposedByMe': false,
      },
    };

AskedService _ownApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });
AskedService _publicApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });

Future<void> _frames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await _frames(tester, 4);
  await tester.tap(f);
  await _frames(tester);
}

Future<void> _pump(WidgetTester tester, Widget page, UsersCubit cubit) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(400, 900);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: page),
        ),
      ),
    ),
  ));
  await _frames(tester, 6);
}

/// One door of a page without a sheet: who is signed in, the offer, the page, and how the door is pressed.
class _Door {
  const _Door(this.name, this.who, this.asCustomer, this.visit, this.press, this.landed, {this.preOneReads = 0});
  final String name;
  final String who;
  final bool asCustomer;
  final bool visit;
  final Future<void> Function(WidgetTester) press;

  /// What the server's offer says once the write has landed.
  final bool Function(Map<String, dynamic> server) landed;

  /// The reads of ONE offer (D18) the door makes before it writes: the hire's check after the confirm (review A, F1; offrw B6b: it used to be a read of
  /// the page's list, which the counts below had to allow for). No door reads the list before it writes. The counts below are what the REFUSAL costs.
  final int preOneReads;

  Future<({_Store store, _Cubit cubit})> open(WidgetTester tester) async {
    userPhone = who;
    final _Store store = _Store(_offer(asCustomer: asCustomer, visitWaits: visit));
    final _Cubit cubit = _Cubit(store, who);
    final Widget page = asCustomer
        ? Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: _ownApiRow())))
        : MyQuotePage(askedService: _publicApiRow());
    await _pump(tester, page, cubit);
    return (store: store, cubit: cubit);
  }
}

final List<_Door> _doors = <_Door>[
  _Door('the contractor\'s withdrawal', _contractor, false, false, (WidgetTester t) async {
    await _tap(t, find.text('سحب العرض'));
    await _tap(t, find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, 'سحب العرض')));
  }, (Map<String, dynamic> s) => s['status'] == 'withdrawn'),
  _Door('the customer\'s hire', _customer, true, false, (WidgetTester t) async {
    await _tap(t, find.byKey(const ValueKey<String>('offerAccept-api:q1')));
    await _tap(t, find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, 'قبول')));
  }, (Map<String, dynamic> s) => s['status'] == 'approved', preOneReads: 1),
  _Door('the customer\'s refusal of the offer', _customer, true, false, (WidgetTester t) async {
    await _tap(t, find.byKey(const ValueKey<String>('offerReject-api:q1')));
    await _tap(t, find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, 'رفض')));
  }, (Map<String, dynamic> s) => s['status'] == 'rejected'),
  _Door('the customer\'s answer to a visit («يناسبني»)', _customer, true, true, (WidgetTester t) async {
    await _tap(t, find.text('يناسبني'));
  }, (Map<String, dynamic> s) => s['visitStatus'] == 'confirmed'),
  _Door('the customer\'s answer to a visit («لا يناسبني»)', _customer, true, true, (WidgetTester t) async {
    await _tap(t, find.text('لا يناسبني'));
  }, (Map<String, dynamic> s) => s['visitStatus'] == 'declined'),
];

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  for (final _Door door in _doors) {
    group(door.name, () {
      testWidgets('EVERY 409 reason of kApiConflictMessages says ITS sentence and the page reads exactly ONCE (APP-RE)',
          (WidgetTester tester) async {
        for (final String reason in kApiConflictMessages.keys) {
          final ({_Store store, _Cubit cubit}) w = await door.open(tester);
          w.store.refusal = _conflict(reason);
          final int before = w.store.reads;
          final int oneBefore = w.store.oneReads + door.preOneReads;
          await door.press(tester);
          expect(w.store.attempts, 1, reason: '$reason: the door was asked once');
          // The hire's `answer_first` is the one reason whose sentence is not said here: the page reads the offer, finds nothing waiting on her (this fake
          // holds none) and says what is true, that the offer moved and nothing was accepted (B-N-1). With something waiting it opens the sheet instead
          // (hire_answer_first_test).
          final String said = door.name == 'the customer\'s hire' && reason == 'answer_first' ? kHireOfferMovedLine : kApiConflictMessages[reason]!;
          expect(find.text(said), findsWidgets, reason: '$reason: its sentence is on screen');
          // ONE read after the refusal, as before: the offer's own (D18) where the hire's `answer_first` sends the page to look for what waits on her,
          // the page's list for every other reason. Never both, and never the list for that one (offrw B6b).
          final bool oneOffer = door.name == 'the customer\'s hire' && reason == 'answer_first';
          expect(w.store.reads - before, oneOffer ? 0 : 1, reason: '$reason: ONE read of the list, or none where the offer was read by itself');
          expect(w.store.oneReads - oneBefore, oneOffer ? 1 : 0, reason: '$reason: ONE read of the offer where `answer_first` looks for what waits, else none');
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 5));
        }
      });

      testWidgets('A 404 reads again too; a 429 reads NOTHING and nothing presses the button again for the person (FL13)',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) a = await door.open(tester);
        a.store.refusal = const ApiException(404, 'not_found');
        final int beforeA = a.store.reads;
        await door.press(tester);
        expect(find.text(kApiMessages['not_found']!), findsWidgets);
        expect(a.store.reads - beforeA, 1);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));

        final ({_Store store, _Cubit cubit}) b = await door.open(tester);
        b.store.refusal = const ApiException(429, 'rate_limited');
        final int beforeB = b.store.reads;
        await door.press(tester);
        expect(find.text(kApiMessages['rate_limited']!), findsWidgets, reason: 'the sentence');
        expect(b.store.reads - beforeB, 0, reason: 'a meter says nothing moved: no read');
        await tester.pump(const Duration(seconds: 30));
        expect(b.store.attempts, 1, reason: 'no automatic retry');
        expect(b.store.reads - beforeB, 0);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });

      testWidgets('A 422 keeps today\'s behaviour: the sentence, and no read', (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await door.open(tester);
        w.store.refusal = const ApiException(422, 'invalid');
        final int before = w.store.reads;
        await door.press(tester);
        expect(w.store.attempts, 1);
        expect(w.store.reads - before, 0);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });

      testWidgets('THE WRITE LANDED AND THE ANSWER NEVER CAME: the page reads first and the failed line is never said '
          '(APP-FAIL-TIMEOUT)', (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await door.open(tester);
        w.store.landThenSilent = true;
        final List<bool> spokenAtRead = <bool>[];
        w.store.onRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
        final int before = w.store.reads;
        await door.press(tester);
        await _frames(tester, 10);
        expect(w.store.attempts, 1, reason: 'sent once, not again');
        expect(door.landed(w.store.server), isTrue, reason: 'CONTROL: it did land');
        expect(w.store.reads - before, greaterThanOrEqualTo(1), reason: 'the page read to see');
        expect(spokenAtRead.first, isFalse, reason: 'the first read began before anything was said');
        expect(find.text(kApiMessages['network']!), findsNothing, reason: 'the failed line is never said over a write that landed');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('NO ANSWER AND NOTHING WRITTEN: one read BEFORE the failed line, which is then said; nothing is claimed done',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await door.open(tester);
        w.store.refusal = const ApiException(0, 'network');
        final List<bool> spokenAtRead = <bool>[];
        w.store.onRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
        final int before = w.store.reads;
        await door.press(tester);
        expect(w.store.reads - before, 1, reason: 'read BEFORE speaking: once');
        expect(spokenAtRead, List<bool>.filled(1, false), reason: 'the one read that looks for the write');
        expect(find.text(kApiMessages['network']!), findsWidgets);
        expect(door.landed(w.store.server), isFalse);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });
    });
  }
}
