// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The customer's side of the quotes through the seam (H5-1b-3): the quotes on their own project are
// asked of the STORE, and a hire goes through it with the rivals found by each quote's own address —
// a quote from the API carries no phone, so a comparison of phones would call every rival the
// winner. The API tells the winner and the losers itself, and the API's refusal reaches the page as
// its sentence with nothing mutated.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee21';

/// A customer-side quote store whose answers the test decides, and which remembers what it was asked.
class _Quotes implements CustomerQuotes {
  _Quotes({this.rows = const <ServiceApplication>[], this.refusal});
  final List<ServiceApplication> rows;
  final ApiException? refusal;
  final List<String> asked = <String>[];
  final List<String> approved = <String>[];

  /// D18 (offrw B6b): the one quote, read from the same rows as the list, and what it was asked by.
  final List<String> oneAsked = <String>[];
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async {
    oneAsked.add('${project.apiId}|${quote.apiId}');
    if (readFailure != null) throw readFailure!;
    return rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
  }

  /// Thrown by the one-quote read while set.
  ApiException? readFailure;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    asked.add('${project.apiId}|${project.customerPhone}|${after?.token ?? ''}');
    return QuotesOnPage(rows, next: after == null ? const PageCursor('c2') : null);
  }

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {
    if (refusal != null) throw refusal!;
    approved.add('${_key(quote)} over ${losers.map(_key).join(',')}');
  }

  final List<String> rejected = <String>[];

  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {
    if (refusal != null) throw refusal!;
    rejected.add('${project.apiId}|${_key(quote)}');
  }
}

String _key(ServiceApplication q) => q.apiId.isNotEmpty ? q.apiId : q.contractorPhone;

/// The customer signed in: `phone` reads Firebase Auth's session in the app, which a unit test has none of.
class _Customer extends UsersCubit {
  _Customer(_Quotes quotes) : super() {
    customerQuotes = quotes;
  }
  @override
  String get phone => _customer;
}

/// The customer's own project as «طلباتي» holds it on an API build: its address and their phone.
AskedService _ownApiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true,
    });

/// Quotes as D11 answers them: each its own address, and no phone.
ServiceApplication _apiQuote(String id, {String status = 'pending'}) =>
    ServiceApplication.fromJson(<String, dynamic>{'apiId': id, 'contractorId': 'c-$id', 'contractorPhone': '', 'status': status});

/// Quotes as Firestore holds them: addressed by the contractor's phone.
ServiceApplication _phoneQuote(String phone, {String status = 'pending'}) =>
    ServiceApplication.fromJson(<String, dynamic>{'contractorPhone': phone, 'status': status});

void main() {
  test('THE QUOTES ON THE CUSTOMER\'S OWN PROJECT are asked of the seam, by the project', () async {
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_apiQuote('a')]);
    final _Customer cubit = _Customer(quotes);
    final QuotesOnPage got = await cubit.loadAskedServiceApplications(_ownApiRow());
    expect(quotes.asked, <String>['$_p1|$_customer|']);
    expect(got.items.map(_key), <String>['a']);
    // The next page, from the place the first named (D11-PAGE).
    expect((await cubit.loadAskedServiceApplications(_ownApiRow(), after: got.next)).next, isNull);
    expect(quotes.asked.last, '$_p1|$_customer|c2');
  });

  test('ONE QUOTE of the customer\'s own project is asked of the seam by the project AND the quote (D18), and no page of the list is read; null where the API finds none, a failure raised (offrw B6b)', () async {
    final _Quotes quotes = _Quotes(rows: <ServiceApplication>[_apiQuote('a'), _apiQuote('b')]);
    final _Customer cubit = _Customer(quotes);
    final ServiceApplication? got = await cubit.loadAskedServiceApplication(_ownApiRow(), _apiQuote('b'));
    expect(got == null ? null : _key(got), 'b');
    expect(quotes.oneAsked, <String>['$_p1|b']);
    expect(quotes.asked, isEmpty, reason: 'the list is not read to find one offer');
    expect(await cubit.loadAskedServiceApplication(_ownApiRow(), _apiQuote('z')), isNull);
    quotes.readFailure = const ApiException(503, 'unavailable');
    await expectLater(cubit.loadAskedServiceApplication(_ownApiRow(), _apiQuote('a')), throwsA(isA<ApiException>()),
        reason: 'a read that failed is raised: the hire says it could not check, and does not take it for an offer that is gone');
  });

  test('A HIRE THROUGH THE SEAM finds its rivals by each quote\'s own address — every API quote carries no phone, and a comparison of phones would call every rival the winner', () async {
    final _Quotes quotes = _Quotes();
    final _Customer cubit = _Customer(quotes);
    final AskedService project = _ownApiRow();
    final ServiceApplication a = _apiQuote('a'), b = _apiQuote('b'), c = _apiQuote('c', status: 'withdrawn');
    await cubit.approveApplicationFromCubit(askedService: project, application: b, allApplications: <ServiceApplication>[a, b, c]);
    expect(quotes.approved, <String>['b over a'], reason: 'the undecided rival is the one loser; a withdrawn quote is not one');
    expect(<ServiceApplicationStatus>[a.status, b.status, c.status],
        <ServiceApplicationStatus>[ServiceApplicationStatus.rejected, ServiceApplicationStatus.approved, ServiceApplicationStatus.withdrawn]);
    expect(project.status, AskedServiceStatus.inProgress);
  });

  test('THE API\'S REFUSAL BY NAME reaches the page as its sentence — and nothing is marked decided', () async {
    final _Quotes quotes = _Quotes(refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    final _Customer cubit = _Customer(quotes);
    final AskedService project = _ownApiRow();
    final ServiceApplication a = _apiQuote('a'), b = _apiQuote('b');
    await expectLater(cubit.approveApplicationFromCubit(askedService: project, application: b, allApplications: <ServiceApplication>[a, b]),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'سبق أن قبلت عرضًا على هذا الطلب')));
    expect(<ServiceApplicationStatus>[a.status, b.status], <ServiceApplicationStatus>[ServiceApplicationStatus.pending, ServiceApplicationStatus.pending]);
    expect(project.status, AskedServiceStatus.open);
  });

  test('«رفض» turns that one quote down alone: the rivals and the project untouched', () async {
    final _Quotes quotes = _Quotes();
    final _Customer cubit = _Customer(quotes);
    final AskedService project = _ownApiRow();
    final ServiceApplication a = _apiQuote('a'), b = _apiQuote('b');
    await cubit.rejectApplicationFromCubit(askedService: project, application: b);
    expect(quotes.rejected, <String>['$_p1|b']);
    expect(<ServiceApplicationStatus>[a.status, b.status],
        <ServiceApplicationStatus>[ServiceApplicationStatus.pending, ServiceApplicationStatus.rejected]);
    expect(project.status, AskedServiceStatus.open, reason: 'the project stays open to the other offers');
  });

  test('«رفض» REFUSED reaches the page as the API\'s sentence, and the quote stays undecided', () async {
    final _Quotes quotes = _Quotes(refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_hired'}));
    final _Customer cubit = _Customer(quotes);
    final ServiceApplication b = _apiQuote('b');
    await expectLater(cubit.rejectApplicationFromCubit(askedService: _ownApiRow(), application: b),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'سبق أن قبلت عرضًا على هذا الطلب')));
    expect(b.status, ServiceApplicationStatus.pending);
  });

  test('THE SAME QUOTE is the same by the API\'s address when either carries one, else by the phone — never by two empty phones (API)', () {
    expect(_apiQuote('a').isSameQuoteAs(_apiQuote('a')), isTrue);
    expect(_apiQuote('a').isSameQuoteAs(_apiQuote('b')), isFalse, reason: 'two API quotes share an empty phone');
    expect(_apiQuote('a').isSameQuoteAs(_phoneQuote('')), isFalse, reason: 'an address on one side decides');
  });
}
