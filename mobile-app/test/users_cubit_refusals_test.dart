// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every door that writes an offer keeps WHY it was refused beside its sentence (offrw B2, push 4a; plan §13.1 items 6-7): the
// withdrawal, the customer's hire and refusal, and the visit's move, as the round and the three new doors already do. A page tells
// a 409 or a 404 (the offer moved: read again), a 429 (a meter: never read, wait) and no answer (read before speaking) by it.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';

class _Store implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  ApiException? refusal;
  int writes = 0;

  void _door() {
    if (refusal != null) throw refusal!;
    writes++;
  }

  @override
  Future<void> withdrawOffer(MyOffer offer) async => _door();
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async => _door();
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async => _door();
  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async =>
      _door();
  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
          {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async =>
      _door();
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async => null;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => const QuotesOnPage(<ServiceApplication>[]);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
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
}

AskedService _project() => AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'date': '2026-09-24 10:00:00', 'serviceDetails': 'ترميم مطبخ', 'status': 'open', 'isOpen': true,
    });

ServiceApplication _quote() => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _contractor, 'status': 'pending', 'price': 42000, 'message': 'عرض', 'apiId': 'q-1',
    });

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

/// One door, driven as a page drives it: [run] answers the StateError's message when the door refused.
typedef _Door = Future<void> Function(_Cubit cubit);

Future<String?> _refused(_Door door, _Cubit cubit) async {
  try {
    await door(cubit);
  } on StateError catch (e) {
    return e.message;
  }
  return null;
}

void main() {
  final Map<String, ({String who, _Door door})> doors = <String, ({String who, _Door door})>{
    'withdraw': (
      who: _contractor,
      door: (_Cubit c) => c.withdrawOfferFromCubit(
          MyOffer(application: _quote(), customerPhone: '', serviceDate: '2026-09-24 10:00:00', projectApiId: 'p1'))
    ),
    'hire': (who: _customer, door: (_Cubit c) => c.approveApplicationFromCubit(askedService: _project(), application: _quote(), allApplications: <ServiceApplication>[])),
    'refuse the offer': (who: _customer, door: (_Cubit c) => c.rejectApplicationFromCubit(askedService: _project(), application: _quote())),
    'visit': (
      who: _customer,
      door: (_Cubit c) => c.setSiteVisitFromCubit(
          askedService: _project(),
          application: _quote(),
          status: SiteVisitStatus.proposed,
          visitAt: '2026-12-01T10:00:00.000',
          actorName: 'عميل',
          whenLabel: 'الأحد')
    ),
  };

  for (final MapEntry<String, ({String who, _Door door})> e in doors.entries) {
    group('the ${e.key} door keeps why it was refused', () {
      test('a 409: its sentence is the StateError\'s, and the status and reason sit beside it', () async {
        final _Store store = _Store()..refusal = _conflict('not_pending');
        final _Cubit cubit = _Cubit(store, e.value.who);
        final String? said = await _refused(e.value.door, cubit);
        expect(said, isNotNull);
        final QuoteFailure f = cubit.lastQuoteFailureDetail!;
        expect(<Object?>[f.status, f.reason, f.sentence, f.readsAgain, f.isMeter, f.mayHaveLanded], <Object?>[409, 'not_pending', said, true, false, false]);
      });

      test('a 404 reads again; a 429 is a meter and never does; no answer may have landed', () async {
        final _Store store = _Store();
        final _Cubit cubit = _Cubit(store, e.value.who);
        store.refusal = const ApiException(404, 'not_found');
        await _refused(e.value.door, cubit);
        expect(<bool>[cubit.lastQuoteFailureDetail!.readsAgain, cubit.lastQuoteFailureDetail!.isMeter], <bool>[true, false]);
        store.refusal = const ApiException(429, 'rate_limited');
        await _refused(e.value.door, cubit);
        expect(<bool>[cubit.lastQuoteFailureDetail!.readsAgain, cubit.lastQuoteFailureDetail!.isMeter], <bool>[false, true]);
        store.refusal = const ApiException(0, 'network');
        await _refused(e.value.door, cubit);
        expect(<bool>[cubit.lastQuoteFailureDetail!.readsAgain, cubit.lastQuoteFailureDetail!.mayHaveLanded], <bool>[false, true]);
        store.refusal = const ApiException(504, 'server_error');
        await _refused(e.value.door, cubit);
        expect(<Object?>[cubit.lastQuoteFailureDetail!.status, cubit.lastQuoteFailureDetail!.mayHaveLanded], <Object?>[504, true]);
      });

      test('a write that lands clears the last refusal', () async {
        final _Store store = _Store()..refusal = _conflict('not_pending');
        final _Cubit cubit = _Cubit(store, e.value.who);
        await _refused(e.value.door, cubit);
        expect(cubit.lastQuoteFailureDetail, isNotNull);
        store.refusal = null;
        expect(await _refused(e.value.door, cubit), isNull);
        expect(store.writes, 1);
        expect(cubit.lastQuoteFailureDetail, isNull, reason: 'a later page must not read an old refusal');
      });
    });
  }
}
