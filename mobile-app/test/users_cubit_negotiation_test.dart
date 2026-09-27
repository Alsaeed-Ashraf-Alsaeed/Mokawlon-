// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A quote's negotiation through the seam (H5-1d): a round and a site visit go to the STORE, and the
// other party is told by the cubit only where the store does not tell them itself — asked with a
// quote that CARRIES the phones, since `_notify`-style sends skip an empty recipient and would make
// a store-that-tells test on an API quote pass whatever the store said. A refusal by name reaches
// the page as its sentence, and a visit the viewer just proposed on an API quote reads as theirs.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';

class _Negotiation implements QuoteNegotiation {
  _Negotiation({required this.tellsTheOtherParty, this.refusal});
  @override
  final bool tellsTheOtherParty;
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

class _Bell implements NotificationsFirestore {
  final List<String> told = <String>[];
  @override
  Future<NotificationModel> createEvent({required String recipientPhone, required NotificationEvent event}) async {
    told.add('$recipientPhone|${event.title}');
    throw StateError('the test keeps no inbox');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Whoever is signed in: `phone` reads Firebase Auth's session in the app, which a unit test has none of.
class _Party extends UsersCubit {
  _Party(this.bell, this.me, _Negotiation negotiation) : super(notificationsFirestore: bell) {
    quoteNegotiation = negotiation;
    currentUserModel = UserModel(
      name: me == _customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: me, stars: '0', wasCustomer: me == _customer,
      jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final _Bell bell;
  final String me;
  @override
  String get phone => me;
}

AskedService _project() => AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'date': '2026-09-24 10:00:00', 'serviceDetails': 'ترميم مطبخ', 'status': 'open', 'isOpen': true,
    });

/// A pending quote WITH both phones, so a notice the cubit wrongly writes has somewhere to go.
ServiceApplication _phoned({bool? apiVisit}) => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _contractor, 'status': 'pending', 'price': 42000, 'message': 'عرض',
      if (apiVisit != null) ...<String, dynamic>{'apiId': 'q-1', 'visitProposedByMe': apiVisit},
    });

void main() {
  test('A ROUND THROUGH THE SEAM: a store that tells is not told for, even with both phones on the quote; a store that does not is, as Firestore always was', () async {
    final _Negotiation tells = _Negotiation(tellsTheOtherParty: true);
    final _Party api = _Party(_Bell(), _customer, tells);
    final QuoteRound? filed = await api.fileQuoteRound(askedService: _project(), application: _phoned(), kind: RoundKind.counter, price: 38000);
    expect(filed, isNotNull);
    expect(tells.rounds, <String>['$_contractor|customer|counter|38000|countered']);
    expect(api.bell.told, isEmpty, reason: 'told twice: the door tells (0262), and so did the cubit');

    final _Negotiation silent = _Negotiation(tellsTheOtherParty: false);
    final _Party firestore = _Party(_Bell(), _customer, silent);
    await firestore.fileQuoteRound(askedService: _project(), application: _phoned(), kind: RoundKind.counter, price: 38000);
    expect(firestore.bell.told.single, startsWith('$_contractor|'), reason: 'the contractor is told of the counter');
  });

  test('A ROUND REFUSED BY NAME answers null with the sentence kept for the page — a full negotiation', () async {
    final _Party cubit = _Party(_Bell(), _customer,
        _Negotiation(tellsTheOtherParty: true, refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'rounds_full'})));
    expect(await cubit.fileQuoteRound(askedService: _project(), application: _phoned(), kind: RoundKind.counter, price: 1), isNull);
    expect(cubit.lastQuoteFailure, 'بلغ التفاوض على هذا العرض حدّه من الجولات');
    expect(cubit.bell.told, isEmpty);
  });

  test('A VISIT THROUGH THE SEAM: told once; and a proposal just made on an API quote reads as the viewer\'s own, while a Firestore quote keeps the phone', () async {
    final _Negotiation tells = _Negotiation(tellsTheOtherParty: true);
    final _Party api = _Party(_Bell(), _customer, tells);
    final ServiceApplication fromApi = _phoned(apiVisit: false);
    await api.setSiteVisitFromCubit(askedService: _project(), application: fromApi, status: SiteVisitStatus.proposed,
        visitAt: DateTime(2026, 10, 1, 9).toIso8601String(), actorName: 'عميل', whenLabel: 'الخميس');
    expect(tells.visits, <String>['api:q-1|proposed|$_customer']);
    expect(<Object?>[fromApi.visitStatus, fromApi.visitProposedByMe, fromApi.visitIsMine(_customer)],
        <Object?>[SiteVisitStatus.proposed, true, true]);
    expect(api.bell.told, isEmpty, reason: 'the door told the contractor (0262)');

    final _Negotiation silent = _Negotiation(tellsTheOtherParty: false);
    final _Party firestore = _Party(_Bell(), _customer, silent);
    final ServiceApplication fromFirestore = _phoned();
    await firestore.setSiteVisitFromCubit(askedService: _project(), application: fromFirestore, status: SiteVisitStatus.proposed,
        visitAt: DateTime(2026, 10, 1, 9).toIso8601String(), actorName: 'عميل', whenLabel: 'الخميس');
    expect(<Object?>[fromFirestore.visitProposedByMe, fromFirestore.visitProposedBy], <Object?>[null, _customer]);
    expect(firestore.bell.told.single, startsWith('$_contractor|'));
  });

  test('A VISIT REFUSED BY NAME reaches the page as its sentence, and nothing is mirrored onto the quote', () async {
    final _Party cubit = _Party(_Bell(), _contractor,
        _Negotiation(tellsTheOtherParty: true, refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'own_proposal'})));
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
