// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي» through the seam (H5-1b-3): the list asks the STORE with its filter and builds each
// offer the API answered by its project's address; such an offer opens its project through the
// board's reads — D2, which answers a project's parties after it leaves the board — never by a
// Firestore read with a phone it does not have; and a withdrawal goes through the seam, told to
// the customer by the cubit only where the store does not tell them itself, its refusal by name.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee11';

class _Quotes implements ContractorQuotes {
  _Quotes({required this.tellsTheCustomer, this.rows = const <PageRow>[], this.refusal});
  @override
  final bool tellsTheCustomer;
  @override
  bool get timesTheResponse => tellsTheCustomer;
  @override
  bool get negotiates => !tellsTheCustomer;
  final List<PageRow> rows;
  final ApiException? refusal;
  final List<OfferFilter> askedWith = <OfferFilter>[];
  final List<String> withdrawn = <String>[];

  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async {
    askedWith.add(filter);
    return QueryPage(rows, exhausted: true);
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
  bool get holdsClosed => false;
  @override
  bool get holdsAll => false;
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

/// Firestore, whose project read by phone an API offer must never reach.
class _Firestore extends UsersFirestore {
  final List<String> read = <String>[];
  @override
  Future<AskedService?> fetchAskedService({required String customerPhone, required String serviceDate}) async {
    read.add('$customerPhone|$serviceDate');
    return null;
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

class _Contractor extends UsersCubit {
  _Contractor(this.bell, {required _Quotes quotes, _Board? board}) : super(notificationsFirestore: bell) {
    usersFirestore = fs;
    contractorQuotes = quotes;
    if (board != null) requestsReads = board;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final _Bell bell;
  final _Firestore fs = _Firestore();
  @override
  String get phone => _me;
}

Map<String, dynamic> _pendingQuote() => <String, dynamic>{'contractorPhone': _me, 'contractorName': 'مقاول', 'status': 'pending', 'message': 'عرض', 'price': 42000};
MyOffer _apiOffer() => MyOffer(application: ServiceApplication.fromJson(_pendingQuote()), customerPhone: '', serviceDate: '', projectApiId: _p1);
MyOffer _firestoreOffer() => MyOffer(application: ServiceApplication.fromJson(_pendingQuote()), customerPhone: _customer, serviceDate: '2026-09-24 10:00:00');

void main() {
  test('«عروضي» THROUGH THE SEAM: the filter reaches the store, and an offer the API answered is built by its project\'s address', () async {
    final _Quotes quotes = _Quotes(tellsTheCustomer: true, rows: <PageRow>[
      PageRow(id: 'q-1', data: <String, dynamic>{..._pendingQuote(), 'projectApiId': _p1, 'date': '2026-09-27T08:00:00.000Z'}),
    ]);
    final _Contractor cubit = _Contractor(_Bell(), quotes: quotes);
    await cubit.paginateMyOffers(filter: OfferFilter.pending, reset: true);
    expect(quotes.askedWith, <OfferFilter>[OfferFilter.pending]);
    expect(cubit.myOffers.map((MyOffer o) => o.key), <String>['api:$_p1']);
  });

  test('AN OFFER THE API ANSWERED opens its project by the address, through the board\'s reads (D2) — never a Firestore read by a phone it does not have', () async {
    final _Board board = _Board();
    final _Contractor cubit = _Contractor(_Bell(), quotes: _Quotes(tellsTheCustomer: true), board: board);
    final AskedService? project = await cubit.loadOfferProject(_apiOffer());
    expect(board.opened, <String>[_p1]);
    expect(project?.status, AskedServiceStatus.inProgress, reason: 'the party read\'s state, as D2 answered it');
    expect(cubit.fs.read, isEmpty);
    // The control: a Firestore offer still opens by its path.
    await cubit.loadOfferProject(_firestoreOffer());
    expect(cubit.fs.read, <String>['$_customer|2026-09-24 10:00:00']);
  });

  test('WITHDRAWN THROUGH THE SEAM: a store that tells the customer is not told for; one that does not is, as Firestore always was', () async {
    final _Quotes tells = _Quotes(tellsTheCustomer: true);
    final _Contractor api = _Contractor(_Bell(), quotes: tells);
    await api.withdrawOfferFromCubit(_apiOffer());
    expect(tells.withdrawn, <String>['api:$_p1']);
    expect(api.bell.told, isEmpty, reason: 'the API tells the customer inside the withdrawal (0307)');

    // An API offer carries no customer phone, and `_notify` returns on an empty recipient before
    // the store is asked — so that case alone cannot tell the store's answer from the offer's shape
    // (the mutation round showed it). An offer WITH the phone, on a store that tells: still silent.
    final _Quotes tellsToo = _Quotes(tellsTheCustomer: true);
    final _Contractor phoned = _Contractor(_Bell(), quotes: tellsToo);
    await phoned.withdrawOfferFromCubit(_firestoreOffer());
    expect(phoned.bell.told, isEmpty, reason: 'told twice: the store tells, and so did the cubit');

    final _Quotes silent = _Quotes(tellsTheCustomer: false);
    final _Contractor firestore = _Contractor(_Bell(), quotes: silent);
    await firestore.withdrawOfferFromCubit(_firestoreOffer());
    expect(silent.withdrawn, <String>['$_customer|2026-09-24 10:00:00']);
    expect(firestore.bell.told, <String>['$_customer|تم سحب أحد العروض']);
  });

  test('A WITHDRAWAL REFUSED BY NAME reaches the page as its sentence — too often inside the hour (0307)', () async {
    final _Contractor cubit = _Contractor(_Bell(),
        quotes: _Quotes(tellsTheCustomer: true, refusal: const ApiException(429, 'withdraw_limit')));
    await expectLater(cubit.withdrawOfferFromCubit(_apiOffer()),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'سحبت هذا العرض وأعدته مرات كثيرة خلال وقت قصير — حاول لاحقاً')));
    expect(cubit.bell.told, isEmpty);
  });
}
