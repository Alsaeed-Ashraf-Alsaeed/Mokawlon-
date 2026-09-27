// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The users cubit files a contractor's quote through the seam (H5-1b-3) and asks the STORE what it
// does besides the write. On a store that tells the customer and times the response itself — the
// API — the cubit does neither, so the customer is told once; on one that does not — Firestore —
// it does both, as it always has. A row the API answered is filed with no Firestore read in front
// of it, and the API's refusal reaches the sheet as its sentence.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee02';

/// A quote store whose answers the test decides, and which remembers what it was asked.
class _Quotes implements ContractorQuotes {
  _Quotes({required this.tellsTheCustomer, required this.timesTheResponse, this.isNew = true, this.refusal});
  @override
  final bool tellsTheCustomer;
  @override
  final bool timesTheResponse;
  @override
  bool get negotiates => !tellsTheCustomer;
  final bool isNew;
  final ApiException? refusal;
  final List<String> filed = <String>[];
  final List<String> asked = <String>[];

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    if (refusal != null) throw refusal!;
    filed.add('${project.apiId}|${project.customerPhone}|${application.price}');
    return isNew;
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    asked.add('${project.apiId}|$contractorPhone');
    return null;
  }
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
      QueryPage.end;

  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// Firestore, for the two reads and writes around a filing — the live pre-check and the response
/// time — which the test watches, and nothing else.
class _Firestore extends UsersFirestore {
  final List<String> prechecked = <String>[];
  final List<int> timed = <int>[];
  @override
  Future<AskedService?> fetchAskedService({required String customerPhone, required String serviceDate}) async {
    prechecked.add('$customerPhone|$serviceDate');
    return _firestoreRow();
  }

  @override
  Future<void> recordQuoteResponseTime({required String contractorPhone, required int minutes}) async => timed.add(minutes);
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

/// A contractor signed in: `phone` reads Firebase Auth's session in the app, which a unit test has none of.
class _Contractor extends UsersCubit {
  _Contractor(this.bell) : super(notificationsFirestore: bell);
  final _Bell bell;
  @override
  String get phone => _me;
}

UserModel _contractorModel() => UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

/// Five hours old, so a first quote's answer time is one the cubit folds in.
String get _recently => DateTime.now().subtract(const Duration(hours: 5)).toIso8601String();

AskedService _apiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': _recently, 'serviceDetails': 'ترميم مطبخ', 'status': 'open', 'isOpen': true,
    });
AskedService _firestoreRow() => AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'date': _recently, 'serviceDetails': 'ترميم مطبخ', 'status': 'open', 'isOpen': true,
    });

({_Contractor cubit, _Firestore fs, _Quotes quotes}) _setUp(_Quotes quotes) {
  final _Firestore fs = _Firestore();
  final _Contractor cubit = _Contractor(_Bell())
    ..usersFirestore = fs
    ..contractorQuotes = quotes
    ..currentUserModel = _contractorModel();
  return (cubit: cubit, fs: fs, quotes: quotes);
}

/// The response time is folded in without being awaited; let it land.
Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  test('ON A STORE THAT TELLS AND TIMES ITSELF — the API — a row it answered is filed with no Firestore read in front, and the cubit neither tells the customer nor times the response', () async {
    final s = _setUp(_Quotes(tellsTheCustomer: true, timesTheResponse: true));
    await s.cubit.applyToAskedServiceFromCubit(askedService: _apiRow(), message: 'عرض', price: 42000);
    await _settle();
    expect(s.quotes.filed, <String>['$_p1||42000']);
    expect(s.fs.prechecked, isEmpty, reason: 'a Firestore read by a phone the row does not have');
    expect(s.cubit.bell.told, isEmpty, reason: 'the customer would be told twice — the API already told them');
    expect(s.fs.timed, isEmpty, reason: 'the response time would be counted twice');
  });

  // The row above carries no customer phone, and `_notify` returns on an empty recipient before it
  // asks anything — so that case cannot tell the store's answer from the row's shape (the first
  // mutation round showed it). This one can: a row WITH the customer's phone, on a store that tells.
  test('A STORE THAT TELLS is not told for even on a row that carries the customer\'s phone — the store\'s answer decides, not the row\'s shape', () async {
    final s = _setUp(_Quotes(tellsTheCustomer: true, timesTheResponse: true));
    await s.cubit.applyToAskedServiceFromCubit(askedService: _firestoreRow(), message: 'عرض', price: 42000);
    await _settle();
    expect(s.quotes.filed.length, 1);
    expect(s.cubit.bell.told, isEmpty, reason: 'told twice: the store tells, and so did the cubit');
    expect(s.fs.timed, isEmpty);
  });

  test('ON A STORE THAT DOES NEITHER — Firestore — the live pre-check runs, and a NEW quote is told to the customer and timed, as it always was', () async {
    final s = _setUp(_Quotes(tellsTheCustomer: false, timesTheResponse: false));
    await s.cubit.applyToAskedServiceFromCubit(askedService: _firestoreRow(), message: 'عرض', price: 42000);
    await _settle();
    expect(s.fs.prechecked.length, 1);
    expect(s.cubit.bell.told, <String>['$_customer|عرض جديد على طلبك']);
    expect(s.fs.timed.length, 1);
  });

  test('a RE-FILE is told to nobody and timed by nobody, whatever the store', () async {
    final s = _setUp(_Quotes(tellsTheCustomer: false, timesTheResponse: false, isNew: false));
    await s.cubit.applyToAskedServiceFromCubit(askedService: _firestoreRow(), message: 'عرض معدّل', price: 39000);
    await _settle();
    expect(<Object>[s.cubit.bell.told, s.fs.timed], <Object>[<String>[], <int>[]]);
  });

  test('THE API\'S REFUSAL BY NAME reaches the sheet as its sentence — the StateError the sheet shows as it is', () async {
    final s = _setUp(_Quotes(tellsTheCustomer: true, timesTheResponse: true,
        refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'})));
    await expectLater(s.cubit.applyToAskedServiceFromCubit(askedService: _apiRow(), message: 'عرض'),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'لم يعد هذا الطلب يستقبل عروضًا')));
    expect(s.cubit.bell.told, isEmpty);
  });

  // Rev's instrument (H5-1b-3a F1): the REAL QuotesApi over a client that records the body. The
  // milestones are the one part of a quote the cubit sent as given, and one typed past D13's bounds
  // lost the whole save to a 400 naming no field.
  test('MILESTONES TYPED PAST D13\'S BOUNDS leave the phone clamped — the body the API receives says 100,000,000 riyals and 3,650 days, not what was typed', () async {
    Map<String, dynamic>? sent;
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027),
          refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        sent = jsonDecode(req.body) as Map<String, dynamic>;
        return http.Response(jsonEncode(<String, dynamic>{'id': 'q', 'isNew': true, 'status': 'pending'}), 200,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    );
    final QuotesApi api = QuotesApi(client, PlacesApi(client));
    final _Firestore fs = _Firestore();
    final _Contractor cubit = _Contractor(_Bell())
      ..usersFirestore = fs
      ..contractorQuotes = api
      ..currentUserModel = _contractorModel();
    await cubit.applyToAskedServiceFromCubit(askedService: _apiRow(), message: 'عرض', price: 42000, proposedStages: <ProposedStage>[
      ProposedStage(id: 'p1', title: 'الأساسات', amount: 150000000, durationDays: 4000),
      ProposedStage(id: 'p2', title: 'التشطيب', amount: 22000, durationDays: 20),
    ]);
    expect(sent!['proposedStages'], <Map<String, dynamic>>[
      <String, dynamic>{'stageKey': 'p1', 'title': 'الأساسات', 'amount': 100000000, 'durationDays': 3650, 'note': ''},
      <String, dynamic>{'stageKey': 'p2', 'title': 'التشطيب', 'amount': 22000, 'durationDays': 20, 'note': ''},
    ]);
  });

  test('FIRESTORE KEEPS THE PHONE\'S DUTIES: it neither tells nor times, and its rounds and visits are wired', () {
    final UsersFirestore fs = UsersFirestore();
    expect(<bool>[fs.tellsTheCustomer, fs.timesTheResponse, fs.negotiates], <bool>[false, false, true]);
  });

  test('the caller\'s own quote is asked of the seam, by the project and the caller; and whether the store negotiates is its answer', () async {
    final s = _setUp(_Quotes(tellsTheCustomer: true, timesTheResponse: true));
    expect(await s.cubit.loadMyApplication(_apiRow()), isNull);
    expect(s.quotes.asked, <String>['$_p1|$_me']);
    expect(s.cubit.quotesNegotiate, isFalse);
    expect(_setUp(_Quotes(tellsTheCustomer: false, timesTheResponse: false)).cubit.quotesNegotiate, isTrue);
  });
}
