// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The customer's side of the quotes through the seam (H5-1b-3): the quotes on their own project are
// asked of the STORE, and a hire goes through it with the rivals found by each quote's own address —
// a quote from the API carries no phone, so a comparison of phones would call every rival the
// winner. The winner and the losers are told by the cubit only where the store does not tell them
// itself, and the API's refusal reaches the page as its sentence with nothing mutated.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _c1 = '+966552160050', _c2 = '+966552160051', _c3 = '+966552160052', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee21';

/// A customer-side quote store whose answers the test decides, and which remembers what it was asked.
class _Quotes implements CustomerQuotes {
  _Quotes({required this.tellsTheApplicants, this.rows = const <ServiceApplication>[], this.refusal});
  @override
  final bool tellsTheApplicants;
  final List<ServiceApplication> rows;
  final ApiException? refusal;
  final List<String> asked = <String>[];
  final List<String> approved = <String>[];

  @override
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project) async {
    asked.add('${project.apiId}|${project.customerPhone}');
    return rows;
  }

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {
    if (refusal != null) throw refusal!;
    approved.add('${_key(quote)} over ${losers.map(_key).join(',')}');
  }
}

String _key(ServiceApplication q) => q.apiId.isNotEmpty ? q.apiId : q.contractorPhone;

class _Bell implements NotificationsFirestore {
  final List<String> told = <String>[];
  @override
  Future<NotificationModel> createEvent({required String recipientPhone, required NotificationEvent event}) async {
    told.add('$recipientPhone|${event.title}');
    throw StateError('the test keeps no inbox');
  }

  @override
  Future<int> createEventForMany({required Iterable<String> recipients, required NotificationEvent event, String? excludePhone}) async {
    for (final String phone in recipients) {
      told.add('$phone|${event.title}');
    }
    return recipients.length;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Firestore's own two doors on the customer's side, watched: what the adapter hands them.
class _Firestore extends UsersFirestore {
  final List<String> calls = <String>[];
  @override
  Future<List<ServiceApplication>> fetchAskedServiceApplications({required String customerPhone, required String serviceDate}) async {
    calls.add('read $customerPhone|$serviceDate');
    return <ServiceApplication>[];
  }

  @override
  Future<void> approveApplication({
    required String customerPhone,
    required String serviceDate,
    required String contractorPhone,
    required List<String> rejectedContractorPhones,
  }) async =>
      calls.add('approve $customerPhone|$serviceDate|$contractorPhone over ${rejectedContractorPhones.join(',')}');
}

/// The customer signed in: `phone` reads Firebase Auth's session in the app, which a unit test has none of.
class _Customer extends UsersCubit {
  _Customer(this.bell, _Quotes quotes) : super(notificationsFirestore: bell) {
    customerQuotes = quotes;
  }
  final _Bell bell;
  @override
  String get phone => _customer;
}

/// The customer's own project as «طلباتي» holds it on an API build: its address and their phone.
AskedService _ownApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true,
    });
AskedService _firestoreRow() => AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'date': '2026-09-24 10:00:00', 'serviceDetails': 'ترميم مطبخ', 'status': 'open', 'isOpen': true,
    });

/// Quotes as D11 answers them: each its own address, and no phone.
ServiceApplication _apiQuote(String id, {String status = 'pending'}) =>
    ServiceApplication.fromJson(<String, dynamic>{'apiId': id, 'contractorId': 'c-$id', 'contractorPhone': '', 'status': status});

/// Quotes as Firestore holds them: addressed by the contractor's phone.
ServiceApplication _phoneQuote(String phone, {String status = 'pending'}) =>
    ServiceApplication.fromJson(<String, dynamic>{'contractorPhone': phone, 'status': status});

void main() {
  test('THE QUOTES ON THE CUSTOMER\'S OWN PROJECT are asked of the seam, by the project', () async {
    final _Quotes quotes = _Quotes(tellsTheApplicants: true, rows: <ServiceApplication>[_apiQuote('a')]);
    final _Customer cubit = _Customer(_Bell(), quotes);
    final List<ServiceApplication> got = await cubit.loadAskedServiceApplications(_ownApiRow());
    expect(quotes.asked, <String>['$_p1|$_customer']);
    expect(got.map(_key), <String>['a']);
  });

  test('A HIRE THROUGH THE SEAM finds its rivals by each quote\'s own address — every API quote carries no phone, and a comparison of phones would call every rival the winner', () async {
    final _Quotes quotes = _Quotes(tellsTheApplicants: true);
    final _Customer cubit = _Customer(_Bell(), quotes);
    final AskedService project = _ownApiRow();
    final ServiceApplication a = _apiQuote('a'), b = _apiQuote('b'), c = _apiQuote('c', status: 'withdrawn');
    await cubit.approveApplicationFromCubit(askedService: project, application: b, allApplications: <ServiceApplication>[a, b, c]);
    expect(quotes.approved, <String>['b over a'], reason: 'the undecided rival is the one loser; a withdrawn quote is not one');
    expect(<ServiceApplicationStatus>[a.status, b.status, c.status],
        <ServiceApplicationStatus>[ServiceApplicationStatus.rejected, ServiceApplicationStatus.approved, ServiceApplicationStatus.withdrawn]);
    expect(project.status, AskedServiceStatus.inProgress);
    expect(cubit.bell.told, isEmpty, reason: 'the API\'s door told the winner and the loser (0259)');
  });

  // Every API quote carries no phone, and `_notify` returns on an empty recipient before it asks
  // anything — so the case above cannot tell the store's answer from the quotes' shape (the
  // lesson of the contractor's side). This one can: quotes WITH phones, on a store that tells.
  test('A STORE THAT TELLS is not told for even when the quotes carry phones — the store\'s answer decides; on one that does not, the winner and every loser are told, as they always were', () async {
    final _Quotes tells = _Quotes(tellsTheApplicants: true);
    final _Customer api = _Customer(_Bell(), tells);
    final ServiceApplication w1 = _phoneQuote(_c1), l1 = _phoneQuote(_c2);
    await api.approveApplicationFromCubit(askedService: _firestoreRow(), application: w1, allApplications: <ServiceApplication>[w1, l1]);
    expect(tells.approved, <String>['$_c1 over $_c2']);
    expect(api.bell.told, isEmpty, reason: 'told twice: the store tells, and so did the cubit');

    final _Quotes silent = _Quotes(tellsTheApplicants: false);
    final _Customer firestore = _Customer(_Bell(), silent);
    final ServiceApplication w2 = _phoneQuote(_c1), l2 = _phoneQuote(_c2), l3 = _phoneQuote(_c3);
    await firestore.approveApplicationFromCubit(askedService: _firestoreRow(), application: w2, allApplications: <ServiceApplication>[w2, l2, l3]);
    expect(silent.approved, <String>['$_c1 over $_c2,$_c3']);
    expect(firestore.bell.told, <String>['$_c1|تم قبول عرضك', '$_c2|لم يتم قبول عرضك', '$_c3|لم يتم قبول عرضك']);
  });

  test('THE API\'S REFUSAL BY NAME reaches the page as its sentence — and nothing is marked decided, and nobody is told', () async {
    final _Quotes quotes = _Quotes(tellsTheApplicants: true,
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    final _Customer cubit = _Customer(_Bell(), quotes);
    final AskedService project = _ownApiRow();
    final ServiceApplication a = _apiQuote('a'), b = _apiQuote('b');
    await expectLater(cubit.approveApplicationFromCubit(askedService: project, application: b, allApplications: <ServiceApplication>[a, b]),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'سبق أن قبلت عرضًا على هذا الطلب')));
    expect(<ServiceApplicationStatus>[a.status, b.status], <ServiceApplicationStatus>[ServiceApplicationStatus.pending, ServiceApplicationStatus.pending]);
    expect(project.status, AskedServiceStatus.open);
    expect(cubit.bell.told, isEmpty);
  });

  test('FIRESTORE, through the same seam: the project\'s subcollection read by its path, and one batch naming the winner and every loser by phone', () async {
    final _Firestore fs = _Firestore();
    await fs.fetchQuotesOn(_firestoreRow());
    await fs.approve(_firestoreRow(), _phoneQuote(_c1), losers: <ServiceApplication>[_phoneQuote(_c2), _phoneQuote(_c3)]);
    expect(fs.calls, <String>[
      'read $_customer|2026-09-24 10:00:00',
      'approve $_customer|2026-09-24 10:00:00|$_c1 over $_c2,$_c3',
    ]);
  });

  test('THE SAME QUOTE is the same by the API\'s address when either carries one, else by the phone — never by two empty phones', () {
    expect(_apiQuote('a').isSameQuoteAs(_apiQuote('a')), isTrue);
    expect(_apiQuote('a').isSameQuoteAs(_apiQuote('b')), isFalse, reason: 'two API quotes share an empty phone');
    expect(_phoneQuote(_c1).isSameQuoteAs(_phoneQuote(_c1)), isTrue);
    expect(_phoneQuote(_c1).isSameQuoteAs(_phoneQuote(_c2)), isFalse);
    expect(_apiQuote('a').isSameQuoteAs(_phoneQuote('')), isFalse, reason: 'an address on one side decides');
  });
}
