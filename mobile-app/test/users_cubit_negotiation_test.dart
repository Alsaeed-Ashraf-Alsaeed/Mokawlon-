// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next) async {
    if (refusal != null) throw refusal!;
    rounds.add('${quote.quoteKey}|${round.by.name}|${round.kind.name}|${round.price}|${next.name}');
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
ServiceApplication _phoned({bool? apiVisit}) => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _contractor, 'status': 'pending', 'price': 42000, 'message': 'عرض',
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
