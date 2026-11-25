// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What a price talk's three round doors do when they are REFUSED or never answer (offrw B2, push 4a; plan §13.1 items 6, 7, 8,
// DECISIONS A.8 and A.9; APP-RE, APP-RE-STUCK, APP-FAIL-TIMEOUT, APP-MSG): every 409 reason says its sentence, closes the sheet and
// reads the page ONCE; a 429 says its sentence, keeps the sheet, reads NOTHING and makes the send wait; no answer reads before it
// speaks; and the very send just refused is not offered again over an offer the read did not change. Six doors: the contractor's
// and the customer's counter, acceptance and refusal, each through the real page and its real sheet over a store that counts what
// the page reads. Every other door (first send, withdrawal, hire, refusal of the offer, the visit) is in offer_refusals_pages_test.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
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
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';

/// The server's offer, as a map the store writes into and every read copies out of.
class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _Store(this.server, {required this.asCustomer});
  final Map<String, dynamic> server;
  final bool asCustomer;

  /// What the page read (`fetchQuotesOn`, `fetchMyQuote`): the count every test compares.
  int reads = 0;
  int attempts = 0;
  ApiException? refusal;

  /// The write lands, and then no answer comes (a timeout after the server committed).
  bool landThenSilent = false;

  /// What lands is another price than the one sent (another phone's counter, committed meanwhile).
  num? landAs;

  /// What the server does as it refuses: a state that moves under the page, so the read after it shows something else.
  void Function()? onRefusal;

  /// Called at each read: what was on screen as the page read.
  void Function()? onRead;

  /// While set, a read does not answer until it completes: a slow network, so what the person sees meanwhile can be asserted.
  Completer<void>? readGate;

  ServiceApplication _copy() => ServiceApplication.fromJson(jsonDecode(jsonEncode(server)) as Map<String, dynamic>);

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    attempts++;
    if (refusal != null) {
      onRefusal?.call();
      throw refusal!;
    }
    (server['rounds'] as List<dynamic>).add(<String, dynamic>{
      'by': round.by.name, 'kind': round.kind.name, 'price': landAs ?? round.price, 'note': round.note, 'at': DateTime.now().toIso8601String(),
    });
    server['negotiation'] = next.name;
    if (round.kind == RoundKind.counter && round.by == RoundBy.contractor) server['price'] = round.price;
    if (landThenSilent) throw const ApiException(0, 'network');
  }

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
    if (readGate != null) await readGate!.future;
    return QuotesOnPage(<ServiceApplication>[_copy()]);
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    onRead?.call();
    if (readGate != null) await readGate!.future;
    return _copy();
  }

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {}
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {}
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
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

String _hoursAgo(int h) => DateTime.now().subtract(Duration(hours: h)).toIso8601String();

Map<String, dynamic> _round(String by, String kind, {num price = 0}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': '', 'at': _hoursAgo(1)};

/// An offer as the contractor reads their own (D12) or the customer reads it (D11).
Map<String, dynamic> _offer({required bool asCustomer, num price = 40000, List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[]}) =>
    <String, dynamic>{
      if (asCustomer) ...<String, dynamic>{'apiId': 'q1', 'contractorId': 'c-q1', 'contractorName': 'مقاول q1', 'contractorPhone': ''}
      else ...<String, dynamic>{'apiId': 'q-mine', 'contractorPhone': _contractor},
      'status': 'pending', 'message': 'عرض', 'price': price, 'filedPrice': 40000, 'date': _hoursAgo(5),
      'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': <Map<String, dynamic>>[...rounds], 'priceMode': 'total',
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

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit, {Size size = const Size(400, 900), double text = 1.0}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester, 4);
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await _frames(tester, 4);
  await tester.tap(f);
  await _frames(tester);
}

ValueKey<String> _k(String key) => ValueKey<String>(key);
final Finder _sheetTitle = find.byKey(_k('priceSheetTitle'));
final Finder _price = find.byKey(_k('priceSheetPrice'));
final Finder _message = find.byKey(_k('priceSheetMessage'));
final Finder _send = find.byKey(_k('priceSheetSend'));
final Finder _declineSend = find.byKey(_k('declineSheetSend'));
final Finder _confirmSend = find.byKey(_k('priceConfirmSend'));
final Finder _stuckLine = find.byKey(_k('offerStuckLine'));
final Finder _error = find.byKey(_k('priceSheetError'));

/// Whether the button under [key] can be pressed (an ElevatedButton itself, or inside a ProfileActionButton).
bool _pressable(WidgetTester tester, Finder key) {
  final Finder button = find.descendant(of: key, matching: find.byType(ElevatedButton));
  final ElevatedButton b = button.evaluate().isNotEmpty ? tester.widget<ElevatedButton>(button) : tester.widget<ElevatedButton>(key);
  return b.onPressed != null;
}

/// One of the six round doors: who is signed in, the offer on the server, how the sheet opens and how its send is pressed.
class _Door {
  const _Door(this.name, this.who, this.counters, this.open, this.send, {required this.kind, this.sentPrice});
  final String name;
  final String who;
  final String kind;
  final num? sentPrice;

  /// Whether this door's server offer waits on the signed-in side (false: a customer's first counter).
  final bool counters;
  final Future<void> Function(WidgetTester) open;
  final Future<void> Function(WidgetTester, {String message}) send;
  bool get asCustomer => who == _customer;

  Map<String, dynamic> offer() {
    if (asCustomer) {
      return _offer(
          asCustomer: true,
          price: counters ? 39000 : 40000,
          rounds: counters ? <Map<String, dynamic>>[_round('contractor', 'counter', price: 39000)] : const <Map<String, dynamic>>[]);
    }
    return _offer(asCustomer: false, rounds: <Map<String, dynamic>>[_round('customer', 'counter', price: 36000)]);
  }
}

Future<void> _typeAndSend(WidgetTester tester, {String message = 'أقل قليلًا'}) async {
  await tester.enterText(_price, '38000');
  await tester.enterText(_message, message);
  await _tap(tester, _send);
  await _tap(tester, _confirmSend);
}

final List<_Door> _doors = <_Door>[
  _Door('the contractor\'s «سعر آخر»', _contractor, true, (WidgetTester t) => _tap(t, find.text('سعر آخر')),
      (WidgetTester t, {String message = 'أقل قليلًا'}) => _typeAndSend(t, message: message), kind: 'counter', sentPrice: 38000),
  _Door('the contractor\'s acceptance', _contractor, true, (WidgetTester t) => _tap(t, find.text('قبول السعر 36,000 ريال')),
      (WidgetTester t, {String message = ''}) async {
    if (message.isNotEmpty) await t.enterText(_message, message);
    await _tap(t, _send);
  }, kind: 'accepted'),
  _Door('the contractor\'s refusal', _contractor, true, (WidgetTester t) => _tap(t, find.text('رفض السعر')),
      (WidgetTester t, {String message = ''}) async {
    if (message.isNotEmpty) await t.enterText(_message, message);
    await _tap(t, _declineSend);
  }, kind: 'declined'),
  _Door('the customer\'s «سعر مقابل»', _customer, false, (WidgetTester t) => _tap(t, find.byKey(_k('offerCounter-api:q1'))),
      (WidgetTester t, {String message = 'أقل قليلًا'}) => _typeAndSend(t, message: message), kind: 'counter', sentPrice: 38000),
  _Door('the customer\'s acceptance', _customer, true, (WidgetTester t) => _tap(t, find.text('قبول السعر 39,000 ريال')),
      (WidgetTester t, {String message = ''}) async {
    if (message.isNotEmpty) await t.enterText(_message, message);
    await _tap(t, _send);
  }, kind: 'accepted'),
  _Door('the customer\'s refusal', _customer, true, (WidgetTester t) => _tap(t, find.text('رفض السعر')),
      (WidgetTester t, {String message = ''}) async {
    if (message.isNotEmpty) await t.enterText(_message, message);
    await _tap(t, _declineSend);
  }, kind: 'declined'),
];

Future<({_Store store, _Cubit cubit})> _open(WidgetTester tester, _Door door, {Size size = const Size(400, 900), double text = 1.0}) async {
  userPhone = door.who;
  final _Store store = _Store(door.offer(), asCustomer: door.asCustomer);
  final _Cubit cubit = _Cubit(store, door.who);
  await _pump(tester, door.asCustomer ? _ownApiRow() : _publicApiRow(), cubit, size: size, text: text);
  return (store: store, cubit: cubit);
}

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    // A tap that lands on nothing is a failed test, not a warning: without it an absence checked after a missed tap passes (B NIT 8).
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  group('EVERY 409 reads the page again, once (APP-RE, RR7)', () {
    for (final _Door door in _doors) {
      testWidgets('${door.name}: every reason of kApiConflictMessages says ITS sentence, closes the sheet and costs exactly ONE read',
          (WidgetTester tester) async {
        for (final String reason in kApiConflictMessages.keys) {
          final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
          w.store.refusal = _conflict(reason);
          await door.open(tester);
          expect(_sheetTitle, findsOneWidget, reason: 'CONTROL: the sheet is open before the send ($reason)');
          final int before = w.store.reads;
          await door.send(tester);
          expect(w.store.attempts, 1, reason: '$reason: the door was asked once');
          expect(find.text(kApiConflictMessages[reason]!), findsOneWidget, reason: '$reason: its sentence is on screen');
          expect(_sheetTitle, findsNothing, reason: '$reason: the sheet is gone');
          expect(w.store.reads - before, 1, reason: '$reason: ONE read, by the page, after the sheet');
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 5));
        }
      });

      testWidgets('${door.name}: a 404 (the offer is gone) reads again too, and an unknown 409 reason says the generic line',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.refusal = const ApiException(404, 'not_found');
        await door.open(tester);
        final int before = w.store.reads;
        await door.send(tester);
        expect(_sheetTitle, findsNothing);
        expect(find.text(kApiMessages['not_found']!), findsOneWidget);
        expect(w.store.reads - before, 1);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
        final ({_Store store, _Cubit cubit}) u = await _open(tester, door);
        u.store.refusal = _conflict('a_reason_nobody_knows');
        await door.open(tester);
        final int beforeU = u.store.reads;
        await door.send(tester);
        expect(find.text(kApiGenericMessage), findsOneWidget, reason: 'the generic line for a 409 nobody named');
        expect(_sheetTitle, findsNothing);
        expect(u.store.reads - beforeU, 1);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });
    }

    // APP-SUSP-CTR (offrw B2, Q14 a, case CU31): the contractor's account is suspended, so the customer's counter and acceptance are
    // refused `contractor_away` («المقاول غير متاح حاليًا»). No reader says it beforehand (D11 carries no flag for it: the notes of F4),
    // so the refusal is how the card learns it: the sentence, the sheet gone, one read.
    testWidgets('A SUSPENDED CONTRACTOR (Q14 a): the customer\'s «سعر مقابل» and acceptance are refused «المقاول غير متاح حاليًا», '
        'the sheet closes and the card reads once', (WidgetTester tester) async {
      for (final _Door door in <_Door>[_doors[3], _doors[4]]) {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.refusal = _conflict('contractor_away');
        await door.open(tester);
        final int before = w.store.reads;
        await door.send(tester);
        expect(find.text('المقاول غير متاح حاليًا'), findsOneWidget, reason: '${door.name}: the sentence');
        expect(_sheetTitle, findsNothing, reason: '${door.name}: the sheet is gone');
        expect(w.store.reads - before, 1, reason: '${door.name}: one read');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      }
    });

    // 0515 (offrw B3; the owner's Q13 a: no price from the customer first): a counter on an offer whose price is zero is refused `price_not_set`, for either
    // side. It goes through the same 409 rule as every other refusal (the sentence, the sheet gone, ONE read), and the card the read draws has no «سعر مقابل» and no
    // «سعر آخر» (their getters need a price), while the answers to a counter that already waited (a legacy one) stay.
    testWidgets('`price_not_set` on the customer\'s «سعر مقابل»: the sentence, the sheet gone, one read, and the card then draws no «سعر مقابل»',
        (WidgetTester tester) async {
      final _Door door = _doors[3];
      final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
      w.store
        ..refusal = _conflict('price_not_set')
        ..onRefusal = () {
          w.store.server['price'] = 0;
          w.store.server['filedPrice'] = 0;
        };
      expect(find.byKey(_k('offerCounter-api:q1')), findsOneWidget, reason: 'CONTROL: the page showed «سعر مقابل» over the price it read');
      await door.open(tester);
      final int before = w.store.reads;
      await door.send(tester);
      expect(w.store.attempts, 1);
      expect(find.text(kApiConflictMessages['price_not_set']!), findsOneWidget, reason: 'its sentence is on screen');
      expect(_sheetTitle, findsNothing);
      expect(w.store.reads - before, 1, reason: 'one read');
      expect(find.byKey(_k('offerCounter-api:q1')), findsNothing, reason: 'the read shows a priceless offer: no «سعر مقابل» is drawn over it');
    });

    testWidgets('`price_not_set` on the contractor\'s «سعر آخر»: the same, and the answers to the customer\'s waiting counter stay (a legacy one is still answerable)',
        (WidgetTester tester) async {
      final _Door door = _doors[0];
      final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
      w.store
        ..refusal = _conflict('price_not_set')
        ..onRefusal = () {
          w.store.server['price'] = 0;
          w.store.server['filedPrice'] = 0;
        };
      expect(find.text('سعر آخر'), findsOneWidget, reason: 'CONTROL: «سعر آخر» before the refusal');
      await door.open(tester);
      final int before = w.store.reads;
      await door.send(tester);
      expect(find.text(kApiConflictMessages['price_not_set']!), findsOneWidget);
      expect(_sheetTitle, findsNothing);
      expect(w.store.reads - before, 1);
      expect(find.text('سعر آخر'), findsNothing, reason: 'no price, no counter');
      expect(find.text('رفض السعر'), findsOneWidget, reason: 'the customer\'s waiting counter can still be refused');
    });

    testWidgets('THE SENTENCE DOES NOT WAIT FOR THE READ: with the read still on its way the person already sees why, and the sheet is gone',
        (WidgetTester tester) async {
      for (final _Door door in <_Door>[_doors[0], _doors[4]]) {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.refusal = _conflict('talk_moved');
        await door.open(tester);
        w.store.readGate = Completer<void>();
        final int before = w.store.reads;
        await door.send(tester);
        expect(w.store.reads - before, 1, reason: 'the read has begun and has not answered');
        expect(find.text(kApiConflictMessages['talk_moved']!), findsOneWidget, reason: 'the sentence is already on screen');
        expect(_sheetTitle, findsNothing);
        w.store.readGate!.complete();
        await _frames(tester);
        expect(w.store.reads - before, 1, reason: 'and it was the only one');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      }
    });
  });

  group('A 429 waits and reads NOTHING (FL13, APP-MSG)', () {
    for (final _Door door in _doors) {
      testWidgets('${door.name}: the sentence, the sheet stays, zero reads, the send waits kMeterWait and then works',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.refusal = const ApiException(429, 'rate_limited');
        await door.open(tester);
        final int before = w.store.reads;
        await door.send(tester);
        expect(find.text(kApiMessages['rate_limited']!), findsOneWidget, reason: 'the sentence, inside the sheet');
        expect(_error, findsOneWidget);
        expect(_sheetTitle, findsOneWidget, reason: 'the sheet stays');
        expect(w.store.reads - before, 0, reason: 'a meter says nothing moved: no read');
        expect(w.store.attempts, 1);
        final Finder sendKey = door.kind == 'declined' ? _declineSend : _send;
        expect(_pressable(tester, sendKey), isFalse, reason: 'the send waits');
        await tester.pump(kMeterWait - const Duration(seconds: 2));
        expect(_pressable(tester, sendKey), isFalse, reason: 'still waiting two seconds before the end');
        await tester.pump(const Duration(seconds: 3));
        expect(_pressable(tester, sendKey), isTrue, reason: 'pressable again; nothing pressed it for the person');
        expect(w.store.attempts, 1, reason: 'no automatic retry');
        expect(w.store.reads - before, 0);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });
    }

    testWidgets('OTHER REFUSALS keep today\'s behaviour: a 422 says its sentence, the sheet stays, no read, no wait', (WidgetTester tester) async {
      final _Door door = _doors[0];
      final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
      w.store.refusal = const ApiException(422, 'same_price');
      await door.open(tester);
      final int before = w.store.reads;
      await door.send(tester);
      expect(_error, findsOneWidget);
      expect(_sheetTitle, findsOneWidget);
      expect(w.store.reads - before, 0);
      expect(_pressable(tester, _send), isTrue, reason: 'no wait: nothing was metered');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('NO ANSWER reads BEFORE it speaks (APP-FAIL-TIMEOUT, RR8, FL3, L15)', () {
    for (final _Door door in _doors) {
      testWidgets('${door.name}: the write landed and the answer never came: «تم الإرسال», the sheet closes, the page already shows it',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.landThenSilent = true;
        await door.open(tester);
        final List<bool> spokenAtRead = <bool>[];
        w.store.onRead = () => spokenAtRead.add(find.text(kSentLine).evaluate().isNotEmpty || find.text(kApiMessages['network']!).evaluate().isNotEmpty);
        final int before = w.store.reads;
        await door.send(tester);
        expect(w.store.attempts, 1, reason: 'sent once, not again');
        expect(find.text(kSentLine), findsOneWidget);
        expect(find.text(kApiMessages['network']!), findsNothing, reason: 'the failure line is never said over a write that landed');
        expect(_sheetTitle, findsNothing);
        // ONE read: the door's own, before it spoke. The opener reads no second time (A-F6: `OfferDoorResult.readDone`).
        expect(w.store.reads - before, 1, reason: 'one read, not two (A-F6)');
        expect(spokenAtRead.first, isFalse, reason: 'the first read began before anything was said');
        expect((w.store.server['rounds'] as List<dynamic>).where((dynamic r) => (r as Map<String, dynamic>)['kind'] == door.kind).length,
            door.kind == 'counter' && door.counters ? 2 : 1,
            reason: 'the round is on the server once (a contractor\'s counter answers the customer\'s one already there)');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });

      testWidgets('${door.name}: no answer and NOTHING written: the read shows it, so the failed line is said and the sheet stays',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.refusal = const ApiException(0, 'network');
        await door.open(tester);
        final List<bool> spokenAtRead = <bool>[];
        w.store.onRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
        final int before = w.store.reads;
        await door.send(tester);
        expect(w.store.reads - before, 1, reason: 'read BEFORE speaking: once');
        expect(spokenAtRead, <bool>[false], reason: 'the failed line was not yet on screen when the read began');
        expect(find.text(kApiMessages['network']!), findsOneWidget);
        expect(find.text(kSentLine), findsNothing, reason: 'nothing is claimed sent');
        expect(_sheetTitle, findsOneWidget, reason: 'the sheet stays');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });
    }
  });

  group('NO ANSWER, and what landed is not what was sent', () {
    testWidgets('a counter at ANOTHER price landed (another phone\'s): the page does not call this send done, and says the failed line',
        (WidgetTester tester) async {
      for (final int doorIndex in <int>[0, 3]) {
        final _Door door = _doors[doorIndex];
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.landThenSilent = true;
        w.store.landAs = 39999;
        await door.open(tester);
        await door.send(tester);
        await _frames(tester, 6);
        expect(find.text(kSentLine), findsNothing, reason: '${door.name}: a round at 39,999 is not the 38,000 sent');
        expect(find.text(kApiMessages['network']!), findsOneWidget, reason: '${door.name}: the failed line is said');
        expect(_sheetTitle, findsOneWidget, reason: '${door.name}: the sheet stays');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      }
    });
  });

  group('THE SAME SEND IS NOT OFFERED AGAIN over an offer the read did not change (APP-RE-STUCK, RR9, LP3)', () {
    for (final _Door door in _doors) {
      testWidgets('${door.name}: refused, read, reopened with the same words: off, with the line; other words or a moved offer: on',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.refusal = _conflict('round_turn');
        await door.open(tester);
        expect(_stuckLine, findsNothing, reason: 'CONTROL: not said before anything was refused');
        await door.send(tester);
        expect(_sheetTitle, findsNothing);
        // The same door, the same offer (the read changed nothing), the same body.
        await door.open(tester);
        final Finder sendKey = door.kind == 'declined' ? _declineSend : _send;
        if (door.kind == 'counter') {
          expect(_stuckLine, findsNothing, reason: 'an empty sheet is not yet the send that was refused');
          await tester.enterText(_price, '38000');
          await tester.enterText(_message, 'أقل قليلًا');
          await tester.pump();
        }
        expect(find.text(kStuckLine), findsOneWidget);
        expect(_stuckLine, findsOneWidget);
        expect(_pressable(tester, sendKey), isFalse, reason: 'the very send just refused is not offered');
        // Other words: the send is back.
        await tester.enterText(_message, 'كلمات أخرى');
        await tester.pump();
        expect(_stuckLine, findsNothing);
        expect(_pressable(tester, sendKey), isTrue, reason: 'another message is another send');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });

      testWidgets('${door.name}: refused, and the offer MOVED by the time of the read: the same words are a new send',
          (WidgetTester tester) async {
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
        w.store.refusal = _conflict('round_turn');
        // The server moves as it refuses: a price the page did not hold.
        w.store.onRefusal = () => w.store.server['price'] = 41234;
        await door.open(tester);
        await door.send(tester);
        await door.open(tester);
        if (door.kind == 'counter') {
          await tester.enterText(_price, '38000');
          await tester.enterText(_message, 'أقل قليلًا');
          await tester.pump();
        }
        expect(_stuckLine, findsNothing, reason: 'the state changed, so the same body is a different question');
        expect(_pressable(tester, door.kind == 'declined' ? _declineSend : _send), isTrue);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });
    }
  });

  // A-F4 (offrw B2 review): the memory compares the OFFER's state. A refusal whose cause is the project (`not_open`), the account
  // relation (`blocked`) or the contractor's suspension (`contractor_away`) clears with the offer unchanged, so the same words must be
  // askable again: the send is on, and no «تعذر حفظ هذا التعديل» is said.
  group('A REFUSAL WHOSE CAUSE IS OUTSIDE THE OFFER is not remembered (A-F4)', () {
    for (final _Door door in _doors) {
      testWidgets('${door.name}: refused `not_open`, `blocked` or `contractor_away`, reopened with the same words: the send is on, no stuck line',
          (WidgetTester tester) async {
        for (final String reason in <String>['not_open', 'blocked', 'contractor_away']) {
          final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
          w.store.refusal = _conflict(reason);
          await door.open(tester);
          await door.send(tester);
          expect(_sheetTitle, findsNothing, reason: '$reason: the sheet closed on its sentence');
          // The cause cleared (the project reopened, the block lifted, the suspension ended): the offer reads the same.
          w.store.refusal = null;
          await door.open(tester);
          final Finder sendKey = door.kind == 'declined' ? _declineSend : _send;
          if (door.kind == 'counter') {
            await tester.enterText(_price, '38000');
            await tester.enterText(_message, 'أقل قليلًا');
            await tester.pump();
          }
          expect(_stuckLine, findsNothing, reason: '$reason: not the very same send once its cause is gone');
          expect(_pressable(tester, sendKey), isTrue, reason: '$reason: the send is on');
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 5));
        }
      });
    }

    testWidgets('CONTROL: a refusal the offer explains (`rounds_full`) is remembered: the same words are off, with the line',
        (WidgetTester tester) async {
      final _Door door = _doors.first;
      final ({_Store store, _Cubit cubit}) w = await _open(tester, door);
      w.store.refusal = _conflict('rounds_full');
      await door.open(tester);
      await door.send(tester);
      w.store.refusal = null;
      await door.open(tester);
      await tester.enterText(_price, '38000');
      await tester.enterText(_message, 'أقل قليلًا');
      await tester.pump();
      expect(_stuckLine, findsOneWidget);
      expect(_pressable(tester, _send), isFalse);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('THE NEW LINES FIT (LY15): «تعذر حفظ هذا التعديل» and the longest 429 sentence, at 320 wide and text 1.3, each size its own test', () {
    for (final (double width, double text) in <(double, double)>[(320, 1.3), (360, 1.0)]) {
      testWidgets('${width.toInt()} wide, text $text: the stuck line and a 429 sentence are whole, inside the sheet, and apart',
          (WidgetTester tester) async {
        final _Door door = _doors[0];
        final ({_Store store, _Cubit cubit}) w = await _open(tester, door, size: Size(width, 900), text: text);
        w.store.refusal = _conflict('round_turn');
        await door.open(tester);
        await door.send(tester);
        // The stuck line, over the same offer and the same words.
        await door.open(tester);
        await tester.enterText(_price, '38000');
        await tester.enterText(_message, 'أقل قليلًا');
        await tester.pump();
        final Finder stuck = find.byKey(_k('offerStuckLine'));
        expect(stuck, findsOneWidget);
        await tester.ensureVisible(stuck);
        await _frames(tester, 3);
        final Rect line = tester.getRect(stuck);
        final Rect sheet = tester.getRect(_sheetTitle.hitTestable().first);
        expect(line.left, greaterThanOrEqualTo(0), reason: 'inside the screen on the left');
        expect(line.right, lessThanOrEqualTo(width), reason: 'inside the screen on the right');
        expect(tester.takeException(), isNull, reason: 'no overflow');
        expect(sheet.width, greaterThan(0));
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));

        // The longest 429 sentence of the offer's doors, in the sheet's error line, with the send waiting under it.
        final ({_Store store, _Cubit cubit}) m = await _open(tester, door, size: Size(width, 900), text: text);
        m.store.refusal = const ApiException(429, 'withdraw_limit');
        await door.open(tester);
        await door.send(tester);
        final Finder error = _error;
        expect(error, findsOneWidget);
        await tester.ensureVisible(error);
        await _frames(tester, 3);
        final Rect said = tester.getRect(error);
        expect(said.left, greaterThanOrEqualTo(0));
        expect(said.right, lessThanOrEqualTo(width));
        final Rect button = tester.getRect(_send);
        expect(said.bottom, lessThanOrEqualTo(button.top + 0.5), reason: 'the sentence ends above the waiting send, no overlap');
        expect(tester.renderObject<RenderParagraph>(find.descendant(of: error, matching: find.byType(RichText)).first).size.width,
            lessThanOrEqualTo(width), reason: 'the paragraph is laid out inside the screen');
        expect(tester.takeException(), isNull, reason: 'no overflow');
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 5));
      });
    }
  });
}
