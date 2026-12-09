// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي» through the seam (H5-1b-3): the list asks the STORE with its filter and builds each
// offer the API answered by its project's address; such an offer opens its project through the
// board's reads — D2, which answers a project's parties after it leaves the board; and a withdrawal
// goes through the seam, which tells the customer itself, its refusal by name.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee11';

class _Quotes implements ContractorQuotes {
  _Quotes({this.rows = const <PageRow>[], this.refusal, this.counts});
  final List<PageRow> rows;
  final ApiException? refusal;
  final OfferCounts? counts;
  final List<OfferFilter> askedWith = <OfferFilter>[];
  final List<String> withdrawn = <String>[];

  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async {
    askedWith.add(filter);
    return OffersPage(rows, exhausted: true, counts: counts);
  }

  @override
  Future<void> withdrawOffer(MyOffer offer) async {
    if (refusal != null) throw refusal!;
    withdrawn.add(offer.key);
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
}

/// The board's reads, for the one project an API offer opens.
class _Board implements RequestsReads {
  final List<String> opened = <String>[];
  @override
  Future<AskedService?> fetchOne(String idOrSlug) async {
    opened.add(idOrSlug);
    return AskedService.fromJson(<String, dynamic>{'apiId': idOrSlug, 'customerPhone': '', 'date': 'x', 'status': 'inProgress'});
  }

  @override
  Future<QueryPage> fetchBoard({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter, List<String> trades = const <String>[]}) async =>
      QueryPage.end;
  @override
  Future<bool> recordView(AskedService project) async => false;
}

class _Contractor extends UsersCubit {
  _Contractor({required _Quotes quotes, _Board? board}) : super() {
    contractorQuotes = quotes;
    if (board != null) requestsReads = board;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _me;
}

Map<String, dynamic> _pendingQuote() => <String, dynamic>{'contractorPhone': _me, 'contractorName': 'مقاول', 'status': 'pending', 'message': 'عرض', 'price': 42000};
MyOffer _apiOffer() => MyOffer(application: ServiceApplication.fromJson(_pendingQuote()), customerPhone: '', serviceDate: '', projectApiId: _p1);

void main() {
  test('«عروضي» THROUGH THE SEAM: the filter reaches the store, and an offer the API answered is built by its project\'s address', () async {
    final _Quotes quotes = _Quotes(rows: <PageRow>[
      PageRow(id: 'q-1', data: <String, dynamic>{..._pendingQuote(), 'projectApiId': _p1, 'date': '2026-09-27T08:00:00.000Z'}),
    ]);
    final _Contractor cubit = _Contractor(quotes: quotes);
    await cubit.paginateMyOffers(filter: OfferFilter.open, reset: true);
    expect(quotes.askedWith, <OfferFilter>[OfferFilter.open]);
    expect(cubit.myOffers.map((MyOffer o) => o.key), <String>['api:$_p1']);
  });

  test('AN OFFER THE API ANSWERED opens its project by the address, through the board\'s reads (D2)', () async {
    final _Board board = _Board();
    final _Contractor cubit = _Contractor(quotes: _Quotes(), board: board);
    final AskedService? project = await cubit.loadOfferProject(_apiOffer());
    expect(board.opened, <String>[_p1]);
    expect(project?.status, AskedServiceStatus.inProgress, reason: 'the party read\'s state, as D2 answered it');
  });

  test('WITHDRAWN THROUGH THE SEAM, by the offer\'s project address: the API tells the customer inside the withdrawal (0307)', () async {
    final _Quotes quotes = _Quotes();
    final _Contractor api = _Contractor(quotes: quotes);
    await api.withdrawOfferFromCubit(_apiOffer());
    expect(quotes.withdrawn, <String>['api:$_p1']);
  });

  // pathwalk seedT P13 (9 Dec 2026), on the phone: after «سحب العرض» the chips drew no number and «عرض المزيد» stood under a list
  // that was whole. The emit carried neither the numbers nor the order, and asked for the list's completion under a key the pager
  // never writes (it writes `…|filter|sort`).
  test('A WITHDRAWAL KEEPS what «عروضي» drew: the chips\' numbers, the order, the chip, and a list already whole', () async {
    const OfferCounts counts = OfferCounts(<OfferFilter, int>{OfferFilter.all: 3, OfferFilter.open: 1, OfferFilter.withdrawn: 0});
    final _Quotes quotes = _Quotes(rows: <PageRow>[
      PageRow(id: 'q-1', data: <String, dynamic>{..._pendingQuote(), 'projectApiId': _p1, 'date': '2026-09-27T08:00:00.000Z', 'chip': 'open'}),
    ], counts: counts);
    final _Contractor cubit = _Contractor(quotes: quotes);
    await cubit.paginateMyOffers(filter: OfferFilter.open, sort: OfferSort.priceHigh, reset: true);
    final MyOffers drawn = cubit.state as MyOffers;
    expect(drawn.completed, isTrue, reason: 'CONTROL: the page read the whole list');
    expect(drawn.counts, same(counts), reason: 'CONTROL: the page drew the numbers');
    await cubit.withdrawOfferFromCubit(cubit.myOffers.single);
    final MyOffers after = cubit.state as MyOffers;
    expect(after.counts, same(counts), reason: 'the chips keep their numbers');
    expect(after.sort, OfferSort.priceHigh, reason: 'the order is kept');
    expect(after.filter, OfferFilter.open, reason: 'the chip is kept');
    expect(after.completed, isTrue, reason: 'the list was whole: no «عرض المزيد»');
    expect(quotes.withdrawn, <String>['api:$_p1']);
    await cubit.close();
  });

  test('A WITHDRAWAL REFUSED BY NAME reaches the page as its sentence — too often inside the hour (0307)', () async {
    final _Contractor cubit = _Contractor(
        quotes: _Quotes(refusal: const ApiException(429, 'withdraw_limit')));
    await expectLater(cubit.withdrawOfferFromCubit(_apiOffer()),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'سحبت هذا العرض وأعدته مرات كثيرة خلال وقت قصير — حاول لاحقًا')));
  });
}
