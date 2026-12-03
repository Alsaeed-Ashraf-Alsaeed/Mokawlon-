// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The users cubit files a contractor's quote through the seam (H5-1b-3); the API tells the customer
// and times the response itself. The API's refusal reaches the sheet as its sentence.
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
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee02';

/// A quote store whose answers the test decides, and which remembers what it was asked.
class _Quotes implements ContractorQuotes {
  _Quotes({this.refusal});
  final ApiException? refusal;
  final List<String> filed = <String>[];
  final List<String> asked = <String>[];

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    if (refusal != null) throw refusal!;
    filed.add('${project.apiId}|${project.customerPhone}|${application.price}');
    return true;
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    asked.add('${project.apiId}|$contractorPhone');
    return null;
  }
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;

  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// A contractor signed in: `phone` reads Firebase Auth's session in the app, which a unit test has none of.
class _Contractor extends UsersCubit {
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

({_Contractor cubit, _Quotes quotes}) _setUp(_Quotes quotes) {
  final _Contractor cubit = _Contractor()
    ..contractorQuotes = quotes
    ..currentUserModel = _contractorModel();
  return (cubit: cubit, quotes: quotes);
}

/// The response time is folded in without being awaited; let it land.
Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  test('A ROW THE API ANSWERED is filed through the store, by its id, at the price', () async {
    final s = _setUp(_Quotes());
    await s.cubit.applyToAskedServiceFromCubit(askedService: _apiRow(), message: 'عرض', price: 42000);
    await _settle();
    expect(s.quotes.filed, <String>['$_p1||42000']);
  });

  test('THE API\'S REFUSAL BY NAME reaches the sheet as its sentence — the StateError the sheet shows as it is', () async {
    final s = _setUp(_Quotes(refusal: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'})));
    await expectLater(s.cubit.applyToAskedServiceFromCubit(askedService: _apiRow(), message: 'عرض'),
        throwsA(isA<StateError>().having((StateError e) => e.message, 'message', 'لم يعد هذا الطلب يستقبل عروضًا')));
  });

  // Rev's instrument (H5-1b-3a F1): the REAL QuotesApi over a client that records the body. The
  // milestones are the one part of a quote the cubit sent as given, and one typed past D13's bounds
  // lost the whole save to a 400 naming no field.
  test('MILESTONES TYPED PAST D13\'S BOUNDS leave the phone clamped — the body the API receives says 100,000,000 riyals and 3,650 days, not what was typed', () async {
    Map<String, dynamic>? sent;
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31),
          refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        sent = jsonDecode(req.body) as Map<String, dynamic>;
        return http.Response(jsonEncode(<String, dynamic>{'id': 'q', 'isNew': true, 'status': 'pending'}), 200,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    );
    final QuotesApi api = QuotesApi(client, PlacesApi(client));
    final _Contractor cubit = _Contractor()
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

  test('the caller\'s own quote is asked of the seam, by the project and the caller; and whether the store negotiates is its answer (API)', () async {
    final s = _setUp(_Quotes());
    expect(await s.cubit.loadMyApplication(_apiRow()), isNull);
    expect(s.quotes.asked, <String>['$_p1|$_me']);
  });
}
