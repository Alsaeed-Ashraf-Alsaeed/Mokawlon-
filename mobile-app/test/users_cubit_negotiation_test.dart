// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A quote's negotiation through the seam (H5-1d): a round and a site visit go to the STORE, which
// tells the other party itself. A refusal by name reaches the page as its sentence, and a visit the
// viewer just proposed on an API quote reads as theirs.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';

class _Negotiation implements QuoteNegotiation {
  _Negotiation({this.refusal});
  final ApiException? refusal;
  final List<String> rounds = <String>[];
  final List<String> visits = <String>[];

  /// The milestones each round carried (0489), null where none were sent.
  final List<List<ProposedStage>?> stagesSent = <List<ProposedStage>?>[];

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    if (refusal != null) throw refusal!;
    rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}|${round.price}|${next.name}');
    stagesSent.add(stages);
  }

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {
    if (refusal != null) throw refusal!;
    visits.add('${quote.quoteKey}|${status.name}|$proposedBy');
  }
}

/// Whoever is signed in: `phone` reads Firebase Auth's session in the app, which a unit test has none of.
class _Party extends UsersCubit {
  _Party(this.me, _Negotiation negotiation) : super() {
    quoteNegotiation = negotiation;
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

/// A pending quote with the contractor's phone, and the API's address when [apiVisit] is given.
ServiceApplication _phoned({bool? apiVisit, String status = 'pending'}) => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _contractor, 'status': status, 'price': 42000, 'message': 'عرض',
      if (apiVisit != null) ...<String, dynamic>{'apiId': 'q-1', 'visitProposedByMe': apiVisit},
    });

void main() {
  test('A ROUND THROUGH THE SEAM is filed by the store, as the customer\'s counter', () async {
    final _Negotiation tells = _Negotiation();
    final _Party api = _Party(_customer, tells);
    final QuoteRound? filed = await api.fileQuoteRound(askedService: _project(), application: _phoned(), kind: RoundKind.counter, price: 38000);
    expect(filed, isNotNull);
    expect(tells.rounds, <String>['$_contractor|customer|counter|38000|countered']);
  });

  test('A ROUND REFUSED BY NAME answers null with the sentence kept for the page — a full negotiation', () async {
    final _Party cubit = _Party(_customer,
        _Negotiation(refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'rounds_full'})));
    expect(await cubit.fileQuoteRound(askedService: _project(), application: _phoned(), kind: RoundKind.counter, price: 1), isNull);
    expect(cubit.lastQuoteFailure, 'بلغ التفاوض على هذا العرض حدّه من الجولات');
  });

  test('OUT OF TURN (rev22, API-ONLY O-3): the side that countered last is refused by the cubit as by the button, '
      'and nothing is sent; the other side may answer it', () async {
    final _Negotiation tells = _Negotiation();
    ServiceApplication countered() => _phoned()
      ..rounds.add(QuoteRound(by: RoundBy.customer, kind: RoundKind.counter, price: 38000, at: '2026-09-24 11:00:00.000000'));
    expect(await _Party(_customer, tells).fileQuoteRound(askedService: _project(), application: countered(), kind: RoundKind.counter, price: 37000),
        isNull);
    expect(tells.rounds, isEmpty, reason: 'the customer countered last: the contractor owes the reply');
    expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: countered(), kind: RoundKind.counter, price: 40000),
        isNotNull);
    expect(tells.rounds, <String>['$_contractor|contractor|counter|40000|countered']);
  });

  test('A DECLINE ANSWERS THE OTHER SIDE\'S COUNTER (rev11\'s FR17 T-b, the door\'s decline_answers_counter): with no counter on '
      'the table, or with one\'s own counter last, the cubit refuses it and sends nothing; the contractor may decline the '
      'customer\'s counter', () async {
    final _Negotiation tells = _Negotiation();
    ServiceApplication withRound(RoundBy by) => _phoned()
      ..rounds.add(QuoteRound(by: by, kind: RoundKind.counter, price: 38000, at: '2026-09-24 11:00:00.000000'));
    expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: _phoned(), kind: RoundKind.declined),
        isNull, reason: 'no counter to decline');
    expect(await _Party(_customer, tells).fileQuoteRound(askedService: _project(), application: withRound(RoundBy.customer), kind: RoundKind.declined),
        isNull, reason: 'the customer\'s own counter is last: there is nothing of the other side\'s to decline');
    // The customer's counter answered already, by an acceptance or by a decline: the latest round is no counter.
    for (final RoundKind answer in <RoundKind>[RoundKind.accepted, RoundKind.declined]) {
      final ServiceApplication answered = withRound(RoundBy.customer)
        ..rounds.add(QuoteRound(by: RoundBy.contractor, kind: answer, at: '2026-09-24 12:00:00.000000'));
      expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: answered, kind: RoundKind.declined),
          isNull, reason: 'after ${answer.name}: nothing left to decline');
    }
    expect(tells.rounds, isEmpty);
    expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: withRound(RoundBy.customer), kind: RoundKind.declined),
        isNotNull, reason: 'CONTROL: the contractor answers the customer\'s counter');
    expect(tells.rounds, <String>['$_contractor|contractor|declined|0|declined']);
  });

  // price talks (owner 18 Nov): the cap is twenty rounds (0489), not eight; the rule is the same at kMaxQuoteRounds.
  test('A DECLINE OR AN ACCEPTANCE PAST THE LAST ROUND is refused like any round: the other side\'s counter is last, but no '
      'round is left (the door\'s rounds_full)', () async {
    final _Negotiation tells = _Negotiation();
    final ServiceApplication full = _phoned();
    for (int i = 0; i < kMaxQuoteRounds; i++) {
      full.rounds.add(QuoteRound(by: i.isEven ? RoundBy.contractor : RoundBy.customer, kind: RoundKind.counter,
          price: 38000 + i, at: '2026-09-24 11:00:00.000000'));
    }
    expect(full.rounds.last.by, RoundBy.customer, reason: 'CONTROL: the customer countered last');
    for (final RoundKind answer in <RoundKind>[RoundKind.declined, RoundKind.accepted]) {
      expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: full, kind: answer),
          isNull, reason: answer.name);
    }
    expect(tells.rounds, isEmpty);
  });

  test('AN ACCEPTANCE ANSWERS THE OTHER SIDE\'S COUNTER, as the door holds it (0263, 0265; rev22\'s TURN F-1): with no counter, '
      'under one\'s own, after a decline or after an acceptance it files nothing; under the other side\'s it files; on a REJECTED '
      'quote the cubit files no round of any kind (rev11\'s FR17 T-a)', () async {
    final _Negotiation tells = _Negotiation();
    ServiceApplication withRound(RoundBy by) => _phoned()
      ..rounds.add(QuoteRound(by: by, kind: RoundKind.counter, price: 38000, at: '2026-09-24 11:00:00.000000'));
    for (final String phone in <String>[_customer, _contractor]) {
      expect(await _Party(phone, tells).fileQuoteRound(askedService: _project(), application: _phoned(), kind: RoundKind.accepted),
          isNull, reason: 'nobody countered: the door answers 409 nothing_to_accept ($phone)');
    }
    expect(await _Party(_customer, tells).fileQuoteRound(askedService: _project(), application: withRound(RoundBy.customer), kind: RoundKind.accepted),
        isNull, reason: 'the customer\'s own counter is last: the other side has made none');
    // The customer's counter answered already: after a decline (0265) or an acceptance (0358, TURN-c) the door refuses another.
    for (final RoundKind answer in <RoundKind>[RoundKind.declined, RoundKind.accepted]) {
      final ServiceApplication answered = withRound(RoundBy.customer)
        ..rounds.add(QuoteRound(by: RoundBy.contractor, kind: answer, at: '2026-09-24 12:00:00.000000'));
      expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: answered, kind: RoundKind.accepted),
          isNull, reason: 'after ${answer.name}');
    }
    expect(tells.rounds, isEmpty);
    // CONTROLS, each a case the door takes (backend/api's negotiation-write.db.test.ts at 124f867f: "0263: an acceptance records
    // the counter it answers" and "0356: a counter out of its maker's turn"): the contractor accepts the customer's counter,
    // which is what «أوافق على …» files, and the customer accepts the contractor's.
    expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: withRound(RoundBy.customer), kind: RoundKind.accepted),
        isNotNull, reason: 'CONTROL: the contractor answers the customer\'s counter');
    expect(await _Party(_customer, tells).fileQuoteRound(askedService: _project(), application: withRound(RoundBy.contractor), kind: RoundKind.accepted),
        isNotNull, reason: 'CONTROL: the customer answers the contractor\'s counter');
    expect(tells.rounds, <String>['$_contractor|contractor|accepted|0|agreed', '$_contractor|customer|accepted|0|agreed']);
    tells.rounds.clear();
    ServiceApplication rejected() => _phoned(status: 'rejected')
      ..rounds.add(QuoteRound(by: RoundBy.customer, kind: RoundKind.counter, price: 38000, at: '2026-09-24 11:00:00.000000'));
    for (final RoundKind kind in RoundKind.values) {
      expect(await _Party(_contractor, tells).fileQuoteRound(askedService: _project(), application: rejected(), kind: kind, price: 39000),
          isNull, reason: kind.name);
    }
    expect(tells.rounds, isEmpty);
  });

  test('A VISIT THROUGH THE SEAM is the store\'s; a proposal just made on an API quote reads as the viewer\'s own', () async {
    final _Negotiation tells = _Negotiation();
    final _Party api = _Party(_customer, tells);
    final ServiceApplication fromApi = _phoned(apiVisit: false);
    await api.setSiteVisitFromCubit(askedService: _project(), application: fromApi, status: SiteVisitStatus.proposed,
        visitAt: DateTime(2026, 10, 1, 9).toIso8601String(), actorName: 'عميل', whenLabel: 'الخميس');
    expect(tells.visits, <String>['api:q-1|proposed|$_customer']);
    expect(<Object?>[fromApi.visitStatus, fromApi.visitProposedByMe, fromApi.visitIsMine(_customer)],
        <Object?>[SiteVisitStatus.proposed, true, true]);
  });

  test('A VISIT REFUSED BY NAME reaches the page as its sentence, and nothing is mirrored onto the quote', () async {
    final _Party cubit = _Party(_contractor,
        _Negotiation(refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'own_proposal'})));
    final ServiceApplication q = _phoned(apiVisit: true)..visitStatus = SiteVisitStatus.proposed;
    await expectLater(
        cubit.setSiteVisitFromCubit(askedService: _project(), application: q, status: SiteVisitStatus.confirmed,
            visitAt: '', actorName: 'مقاول', whenLabel: ''),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'لا يمكنك الرد على موعد اقترحته بنفسك')));
    expect(q.visitStatus, SiteVisitStatus.proposed);
  });

  test('THE QUOTE KEY is its API address when it has one, else its phone — two API quotes never share one', () {
    ServiceApplication api(String id) => ServiceApplication.fromJson(<String, dynamic>{'apiId': id, 'contractorPhone': ''});
    expect(<String>[api('a').quoteKey, api('b').quoteKey, _phoned().quoteKey], <String>['api:a', 'api:b', _contractor]);
  });
}
