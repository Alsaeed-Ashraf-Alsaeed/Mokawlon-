// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The cubit's side of the offer's doors (offrw B2, push 4a; plan §13.1 items 1, 3, 6): a round carries the rounds its page had
// read and the amounts it re-split (by key and by place, never titles or dates); a refusal keeps its status and reason beside
// its sentence, so a page can tell a 409 (read again) from a 429 (never); the 20th round is filed as an answer and never as a
// counter; and «حدد السعر», «تحديث التفاصيل» and the re-split go through their own seam and bring the offer's steps back.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';

class _Round {
  _Round(this.kind, this.stages, this.lineAmounts, this.seenRounds);
  final RoundKind kind;
  final List<ProposedStage>? stages;
  final List<num>? lineAmounts;
  final int? seenRounds;
}

class _Negotiation implements QuoteNegotiation {
  _Negotiation({this.refusal});
  ApiException? refusal;
  final List<_Round> rounds = <_Round>[];

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    if (refusal != null) throw refusal!;
    rounds.add(_Round(round.kind, stages, lineAmounts, seenRounds));
  }

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {}
}

const OfferChange _priced = OfferChange(ordinal: 1, kind: OfferChangeKind.priced, at: '2026-11-24T09:00:00.000Z', price: 42000);
const OfferChange _details = OfferChange(ordinal: 2, kind: OfferChangeKind.details, at: '2026-11-24T10:00:00.000Z', message: 'رسالة جديدة للعميل');

class _Doors implements OfferEdits {
  _Doors({this.refusal});
  final ApiException? refusal;
  final List<String> calls = <String>[];
  OfferPriceDraft? price;
  OfferDetailsDraft? details;
  List<StageAmount>? stageAmounts;
  List<num>? lineAmounts;

  @override
  Future<List<OfferChange>> setPrice(AskedService project, OfferPriceDraft draft) async {
    if (refusal != null) throw refusal!;
    calls.add('price');
    price = draft;
    return <OfferChange>[_priced];
  }

  @override
  Future<List<OfferChange>> setDetails(AskedService project, OfferDetailsDraft draft) async {
    if (refusal != null) throw refusal!;
    calls.add('details');
    details = draft;
    return <OfferChange>[_priced, _details];
  }

  @override
  Future<List<OfferChange>> resplit(AskedService project, {List<StageAmount>? stageAmounts, List<num>? lineAmounts}) async {
    if (refusal != null) throw refusal!;
    calls.add('resplit');
    this.stageAmounts = stageAmounts;
    this.lineAmounts = lineAmounts;
    return <OfferChange>[_priced];
  }
}

class _Party extends UsersCubit {
  _Party(this.me, {_Negotiation? negotiation, _Doors? doors}) : super() {
    if (negotiation != null) quoteNegotiation = negotiation;
    if (doors != null) offerEdits = doors;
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

AskedService _project() => AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'date': '2026-09-24 10:00:00', 'serviceDetails': 'ترميم مطبخ', 'status': 'open', 'isOpen': true,
    });

ServiceApplication _quote({String status = 'pending', List<Map<String, dynamic>>? lines, List<Map<String, dynamic>>? stages}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _contractor, 'status': status, 'price': 42000, 'message': 'عرض', 'apiId': 'q-1',
      if (lines != null) 'priceLines': lines,
      if (stages != null) 'proposedStages': stages,
    });

/// [n] rounds, oldest first, alternating from the customer, the last of them a counter unless [lastKind] says otherwise.
ServiceApplication _talk(int n, {RoundKind lastKind = RoundKind.counter}) {
  final ServiceApplication q = _quote();
  for (int i = 0; i < n; i++) {
    final bool last = i == n - 1;
    q.rounds.add(QuoteRound(
      by: i.isEven ? RoundBy.customer : RoundBy.contractor,
      kind: last ? lastKind : RoundKind.counter,
      price: 30000.0 + i,
      at: '2026-09-24 11:00:00.000000',
    ));
  }
  return q;
}

void main() {
  group('a round', () {
    test('SENDS THE ROUNDS ITS PAGE HAD READ (0512 talk_moved): the object\'s own count when none is handed in, the sheet\'s own '
        'when it is — for every kind, a refusal too', () async {
      final _Negotiation tells = _Negotiation();
      final ServiceApplication three = _talk(3, lastKind: RoundKind.counter); // customer, contractor, customer: the contractor owes the answer
      expect(await _Party(_contractor, negotiation: tells).fileQuoteRound(askedService: _project(), application: three, kind: RoundKind.declined),
          isNotNull);
      expect(tells.rounds.last.seenRounds, 3);
      final ServiceApplication again = _talk(3);
      await _Party(_contractor, negotiation: tells)
          .fileQuoteRound(askedService: _project(), application: again, kind: RoundKind.accepted, price: 30002, seenRounds: 2);
      expect(tells.rounds.last.seenRounds, 2, reason: 'a sheet that opened on 2 rounds says 2, whatever the object holds now');
      // «سعر آخر»: the contractor's counter answers the customer's waiting counter, and carries the page's count too.
      await _Party(_contractor, negotiation: tells)
          .fileQuoteRound(askedService: _project(), application: _talk(3), kind: RoundKind.counter, price: 29000, note: 'سعر آخر');
      expect(tells.rounds.map((_Round r) => r.seenRounds), <int?>[3, 2, 3]);
      // Out of turn (the contractor countered last), the cubit sends nothing.
      final ServiceApplication own = _talk(2); // customer, then the contractor's counter: the customer owes the reply
      expect(await _Party(_contractor, negotiation: tells).fileQuoteRound(askedService: _project(), application: own, kind: RoundKind.counter, price: 1, note: 'ن'),
          isNull);
      expect(tells.rounds.length, 3);
    });

    test('CARRIES THE AMOUNTS of the contractor\'s counter and acceptance by key and by place, never a customer\'s, never a refusal\'s; '
        'and brings the offer to what the door made of them', () async {
      final _Negotiation tells = _Negotiation();
      final List<ProposedStage> split = <ProposedStage>[
        ProposedStage(id: 'k1', title: 'الحفر', amount: 12000), ProposedStage(id: 'k2', title: 'التشطيب', amount: 28000),
      ];
      final ServiceApplication q = _quote(lines: <Map<String, dynamic>>[
        <String, dynamic>{'label': 'المصنعية', 'amount': 30000}, <String, dynamic>{'label': 'المواد', 'amount': 12000},
      ], stages: <Map<String, dynamic>>[
        <String, dynamic>{'stageKey': 'k1', 'id': 'k1', 'title': 'الحفر', 'amount': 20000}, <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 22000},
      ]);
      expect(await _Party(_contractor, negotiation: tells).fileQuoteRound(
              askedService: _project(), application: q, kind: RoundKind.counter, price: 40000, note: 'بعد المعاينة',
              stages: split, lineAmounts: <num>[28000, 12000]),
          isNotNull);
      expect(<Object?>[tells.rounds.single.stages?.map((ProposedStage s) => s.amount), tells.rounds.single.lineAmounts],
          <Object?>[<num>[12000, 28000], <num>[28000, 12000]]);
      expect(<Object?>[q.price, q.priceLines.map((QuotePriceLine l) => '${l.label}=${l.amount}').toList(), q.proposedStages.map((ProposedStage s) => s.amount).toList()],
          <Object?>[40000, <String>['المصنعية=28000', 'المواد=12000'], <num>[12000, 28000]]);

      // The customer's counter: the lists are never sent (the door answers 404 to a customer who sends them).
      final _Negotiation customerTells = _Negotiation();
      await _Party(_customer, negotiation: customerTells).fileQuoteRound(
          askedService: _project(), application: _quote(), kind: RoundKind.counter, price: 38000, note: 'ميزانيتي', stages: split, lineAmounts: <num>[1]);
      expect(<Object?>[customerTells.rounds.single.stages, customerTells.rounds.single.lineAmounts], <Object?>[null, null]);

      // A refusal sends neither.
      final _Negotiation declined = _Negotiation();
      final ServiceApplication waiting = _talk(1); // the customer's counter waits on the contractor
      await _Party(_contractor, negotiation: declined)
          .fileQuoteRound(askedService: _project(), application: waiting, kind: RoundKind.declined, stages: split, lineAmounts: <num>[1]);
      expect(<Object?>[declined.rounds.single.stages, declined.rounds.single.lineAmounts], <Object?>[null, null]);
    });

    test('A LINE LIST that does not match the offer\'s parts is not mirrored onto it (the page reads the offer again)', () async {
      final ServiceApplication q = _quote(lines: <Map<String, dynamic>>[<String, dynamic>{'label': 'المصنعية', 'amount': 42000}]);
      await _Party(_contractor, negotiation: _Negotiation())
          .fileQuoteRound(askedService: _project(), application: q, kind: RoundKind.counter, price: 40000, note: 'ن', lineAmounts: <num>[1, 2]);
      expect(q.priceLines.single.amount, 42000);
    });

    test('A REFUSAL KEEPS ITS STATUS AND REASON beside its sentence: a 409 reads again, a 429 never does, no answer says the write '
        'may have landed — and the next write clears it all', () async {
      Future<QuoteFailure> refuse(ApiException e) async {
        final _Party cubit = _Party(_customer, negotiation: _Negotiation(refusal: e));
        expect(await cubit.fileQuoteRound(askedService: _project(), application: _quote(), kind: RoundKind.counter, price: 1, note: 'ن'), isNull);
        expect(cubit.lastQuoteFailure, cubit.lastQuoteFailureDetail!.sentence);
        return cubit.lastQuoteFailureDetail!;
      }

      final QuoteFailure moved = await refuse(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'talk_moved'}));
      expect(<Object?>[moved.status, moved.code, moved.reason, moved.readsAgain, moved.isMeter, moved.isSilent],
          <Object?>[409, 'conflict', 'talk_moved', true, false, false]);
      expect(moved.sentence, 'تغيّر التفاوض على هذا العرض قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى');
      final QuoteFailure meter = await refuse(const ApiException(429, 'details_limit'));
      expect(<Object?>[meter.status, meter.readsAgain, meter.isMeter], <Object?>[429, false, true]);
      final QuoteFailure silent = await refuse(const ApiException(0, 'network'));
      expect(<Object?>[silent.status, silent.readsAgain, silent.isSilent], <Object?>[0, false, true]);

      // A write that then goes through clears both.
      final _Negotiation flips = _Negotiation(refusal: const ApiException(409, 'conflict'));
      final _Party cubit = _Party(_customer, negotiation: flips);
      await cubit.fileQuoteRound(askedService: _project(), application: _quote(), kind: RoundKind.counter, price: 1, note: 'ن');
      expect(<Object?>[cubit.lastQuoteFailure, cubit.lastQuoteFailureDetail == null], <Object?>[isNotNull, false]);
      flips.refusal = null;
      expect(await cubit.fileQuoteRound(askedService: _project(), application: _quote(), kind: RoundKind.counter, price: 1, note: 'ن'), isNotNull);
      expect(<Object?>[cubit.lastQuoteFailure, cubit.lastQuoteFailureDetail], <Object?>[null, null]);
    });

    test('THE TWENTIETH ROUND IS AN ANSWER (0512): at 19 rounds the waiting counter is accepted or refused and a counter is not filed; '
        'at 20 nothing is', () async {
      for (final RoundKind answer in <RoundKind>[RoundKind.accepted, RoundKind.declined]) {
        final _Negotiation tells = _Negotiation();
        // 19 rounds, the 19th the customer's counter (index 18, even): the contractor answers.
        final ServiceApplication nineteen = _talk(19);
        expect(nineteen.rounds.last.by, RoundBy.customer, reason: 'CONTROL');
        expect(await _Party(_contractor, negotiation: tells).fileQuoteRound(askedService: _project(), application: nineteen, kind: answer, price: 30018),
            isNotNull, reason: '${answer.name} at 19 rounds is the twentieth round');
        expect(tells.rounds.single.seenRounds, 19);
      }
      final _Negotiation tells = _Negotiation();
      expect(await _Party(_contractor, negotiation: tells).fileQuoteRound(
              askedService: _project(), application: _talk(19), kind: RoundKind.counter, price: 29000, note: 'ن'),
          isNull, reason: 'a counter at 19 rounds would be the twentieth: rounds_full');
      expect(await _Party(_customer, negotiation: tells).fileQuoteRound(
              askedService: _project(), application: _talk(18), kind: RoundKind.counter, price: 29000, note: 'ن'),
          isNotNull, reason: 'CONTROL: the nineteenth round may still be a counter (the contractor\'s counter waits at 18: customer answers)');
      for (final RoundKind k in RoundKind.values) {
        expect(await _Party(_contractor, negotiation: tells).fileQuoteRound(askedService: _project(), application: _talk(20), kind: k, price: 1, note: 'ن'),
            isNull, reason: 'at twenty: ${k.name}');
      }
    });
  });

  group('the offer\'s other doors', () {
    test('«حدد السعر» goes through its own seam, brings the offer\'s steps back and mirrors the price the call set', () async {
      final _Doors doors = _Doors();
      final ServiceApplication q = _quote();
      final List<OfferChange>? changes = await _Party(_contractor, doors: doors).setOfferPrice(
          askedService: _project(), application: q, draft: const OfferPriceDraft(price: 45000, startsOn: '2026-12-01', endsOn: '2026-12-31'));
      expect(changes!.map((OfferChange c) => c.ordinal), <int>[1]);
      expect(<Object?>[doors.calls, doors.price!.price, q.price, q.changes.map((OfferChange c) => c.ordinal).toList()],
          <Object?>[<String>['price'], 45000, 45000, <int>[1]]);
    });

    test('«تحديث التفاصيل» and the re-split bring the steps back, replacing the old list (never appending twice)', () async {
      final _Doors doors = _Doors();
      final ServiceApplication q = _quote();
      final _Party cubit = _Party(_contractor, doors: doors);
      await cubit.setOfferDetails(askedService: _project(), application: q, draft: const OfferDetailsDraft(message: 'رسالة جديدة للعميل'));
      await cubit.setOfferDetails(askedService: _project(), application: q, draft: const OfferDetailsDraft(warranty: 'سنة'));
      expect(q.changes.map((OfferChange c) => c.ordinal), <int>[1, 2]);
      await cubit.resplitOffer(
          askedService: _project(), application: q, stageAmounts: <StageAmount>[(stageKey: 'k1', amount: 5)], lineAmounts: <num>[5]);
      expect(<Object?>[doors.calls, doors.stageAmounts, doors.lineAmounts, q.changes.map((OfferChange c) => c.ordinal).toList()],
          <Object?>[<String>['details', 'details', 'resplit'], <StageAmount>[(stageKey: 'k1', amount: 5)], <num>[5], <int>[1]]);
    });

    test('ONLY THE CONTRACTOR\'S OWN PENDING OFFER: a customer, a stranger and an offer no longer pending send nothing', () async {
      final _Doors doors = _Doors();
      expect(await _Party(_customer, doors: doors).setOfferPrice(askedService: _project(), application: _quote(), draft: const OfferPriceDraft(price: 1)), isNull);
      expect(await _Party('+966552160051', doors: doors).setOfferDetails(askedService: _project(), application: _quote(), draft: const OfferDetailsDraft(warranty: 'x')), isNull);
      for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
        expect(await _Party(_contractor, doors: doors).resplitOffer(askedService: _project(), application: _quote(status: status), lineAmounts: <num>[1]),
            isNull, reason: status);
      }
      expect(doors.calls, isEmpty);
    });

    test('A REFUSAL keeps its sentence and its status and reason; the offer is left as it was', () async {
      final _Party cubit = _Party(_contractor,
          doors: _Doors(refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_priced'})));
      final ServiceApplication q = _quote()..changes.add(_priced);
      expect(await cubit.setOfferPrice(askedService: _project(), application: q, draft: const OfferPriceDraft(price: 45000)), isNull);
      expect(cubit.lastQuoteFailure, 'تم تحديد السعر والمدة من قبل. أي سعر جديد يكون من «سعر جديد»');
      expect(<Object?>[cubit.lastQuoteFailureDetail!.status, cubit.lastQuoteFailureDetail!.reason, cubit.lastQuoteFailureDetail!.readsAgain],
          <Object?>[409, 'already_priced', true]);
      expect(<Object?>[q.price, q.changes.length], <Object?>[42000, 1]);

      final _Party meter = _Party(_contractor, doors: _Doors(refusal: const ApiException(429, 'details_limit')));
      expect(await meter.setOfferDetails(askedService: _project(), application: _quote(), draft: const OfferDetailsDraft(warranty: 'x')), isNull);
      expect(<Object?>[meter.lastQuoteFailure, meter.lastQuoteFailureDetail!.readsAgain, meter.lastQuoteFailureDetail!.isMeter],
          <Object?>['حدّثت تفاصيل عرضك مرات كثيرة. حاول مرة أخرى بعد قليل', false, true]);
    });
  });
}
