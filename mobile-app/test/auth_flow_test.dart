// The sign-in flow over the API, driven through AuthCubit with its clients
// over a MockClient: an existing number is signed in and its phone comes from
// /me; a new number keeps a ticket and spends it with a name and a role, then
// the profile the signup page collected becomes B2 and B3 in that order, with
// the picker's words resolved through the catalogues and unknown ones dropped.
// Phone-shaped fixtures are declared in backend/etl/fixtures/known-numbers.txt.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show termsVersion;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/auth_api.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/privacy_policy.dart' show privacyPolicyVersion;
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/ui/pages/otp_page.dart';

const String _phone = '+966552180149';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _refuse(int status, String code, [Map<String, dynamic> extra = const <String, dynamic>{}]) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, ...extra}}), status, headers: _json);
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 7, 'label': 'كهرباء'}]};
Map<String, dynamic> _tokens(String account) => <String, dynamic>{'accountId': account, 'isNew': false, 'accessToken': 'acc', 'accessExpiresIn': 900, 'refreshToken': 'ref', 'refreshValidUntil': '2027-01-01T00:00:00.000Z'};
Map<String, dynamic> _me({String role = 'customer', List<Map<String, dynamic>> trades = const <Map<String, dynamic>>[], int? cityId}) => <String, dynamic>{
      'id': '01a0-me', 'slug': 'سالم', 'phone': _phone, 'name': 'سالم', 'role': role, 'city': cityId == null ? null : <String, dynamic>{'id': cityId, 'name': 'الخرج'},
      'imageUrl': '', 'aboutMe': '', 'verificationStatus': 'unverified', 'nafathVerified': false, 'createdAt': '2026-09-23T10:00:00.000Z',
      'contractor': role == 'contractor' ? <String, dynamic>{'isAvailable': true, 'hourlyRateText': '', 'ratingCount': 0, 'ratingAvg': null, 'trades': trades} : null,
    };

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  final MemoryTokenStore store = MemoryTokenStore();
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: store,
    client: MockClient((http.Request req) async {
      requests.add(req);
      if (req.url.path.endsWith('/places')) return _ok(_places);
      if (req.url.path.endsWith('/trades')) return _ok(_trades);
      return handler(req);
    }),
  );
  AuthCubit cubit() => AuthCubit(otpChallenge: OtpChallenge())
    ..authApi = AuthApi(client)
    ..meApi = MeApi(client)
    ..placesApi = PlacesApi(client)
    ..tradesApi = TradesApi(client);
  List<String> calls() => requests.where((http.Request r) => !r.url.path.endsWith('/places') && !r.url.path.endsWith('/trades')).map((http.Request r) => '${r.method} ${r.url.path}').toList();
  Map<String, dynamic> body(String path) => jsonDecode(requests.lastWhere((http.Request r) => r.url.path.endsWith(path)).body) as Map<String, dynamic>;
}

void main() {
  test('an existing number: A2 stores the tokens, the phone comes from /me, and the outcome is success', () async {
    final _Server s = _Server((http.Request req) {
      if (req.url.path.endsWith('/otp/verify')) return _ok(_tokens('01a0-me'));
      if (req.url.path.endsWith('/me')) return _ok(_me());
      return _refuse(404, 'not_found');
    });
    final AuthCubit c = s.cubit();
    expect(c.apiSignIn, isTrue);
    expect(await c.verifyCode('123456', phone: _phone), OtpResult.success);
    expect(c.lastVerify!.isNew, isFalse);
    expect(c.signedInPhone, _phone);
    expect(s.store.writes, 1);
    expect(s.calls(), <String>['POST /api/v1/auth/otp/verify', 'GET /api/v1/me']);
    expect(s.requests.last.headers['Authorization'], 'Bearer acc');
    await c.close();
  });

  test('a new contractor: the ticket, then A3 with name and role, B1, B2 with the city id, B3 with the trade ids — in that order, unknown words dropped', () async {
    final _Server s = _Server((http.Request req) {
      if (req.url.path.endsWith('/otp/verify')) return _ok(<String, dynamic>{'isNew': true, 'signupToken': 'tkt-1', 'signupValidUntil': '2026-09-23T12:15:00.000Z'});
      if (req.url.path.endsWith('/auth/register')) return _ok(_tokens('01a0-me'));
      if (req.url.path.endsWith('/me/services')) return _ok(_me(role: 'contractor', cityId: 11, trades: <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة', 'primary': true}]));
      if (req.url.path.endsWith('/me')) return _ok(_me(role: 'contractor', cityId: req.method == 'PATCH' ? 11 : null));
      return _refuse(404, 'not_found');
    });
    final AuthCubit c = s.cubit();
    expect(await c.verifyCode('123456', phone: _phone), OtpResult.success);
    expect(c.lastVerify!.isNew, isTrue);
    expect(s.store.writes, 0, reason: 'no tokens until the ticket is spent');
    final UserModel model = UserModel.fromJson(<String, dynamic>{
      'name': 'مؤسسة سالم', 'phone': _phone, 'wasCustomer': false, 'location': 'الخرج',
      'services': <String>['سباكة', 'مهنة لا وجود لها'], 'serial': '1010101010',
    });
    final UserModel me = await c.completeApiSignUp(model: model);
    expect(s.calls(), <String>['POST /api/v1/auth/otp/verify', 'POST /api/v1/auth/register', 'GET /api/v1/me', 'PATCH /api/v1/me', 'PUT /api/v1/me/services']);
    expect(s.body('/auth/register'), <String, dynamic>{
      'signupToken': 'tkt-1', 'name': 'مؤسسة سالم', 'role': 'contractor',
      // The acceptance the signup page asked for, by the versions of the texts this build shows (T-1).
      'consents': <String, dynamic>{'terms': termsVersion, 'privacy': privacyPolicyVersion},
    });
    expect(s.body('/me'), <String, dynamic>{'cityId': 11}, reason: 'the city resolved through the catalogue; the name was already A3\'s');
    expect(s.body('/me/services'), <String, dynamic>{'tradeIds': <int>[3]}, reason: 'the unknown trade word is dropped, never sent');
    expect(s.store.writes, 1);
    expect(c.signedInPhone, _phone);
    expect(me.services, <String>['سباكة']);
    expect(me.wasCustomer, isFalse);
    expect(me.serial, '', reason: 'the CR number has no API field: collected, goes nowhere on this build');
    await c.close();
  });

  test('a new customer from the signup wall: A3 then B1, no B2 (no city given), no B3 (not a contractor)', () async {
    final _Server s = _Server((http.Request req) {
      if (req.url.path.endsWith('/otp/verify')) return _ok(<String, dynamic>{'isNew': true, 'signupToken': 'tkt-2', 'signupValidUntil': '2026-09-23T12:15:00.000Z'});
      if (req.url.path.endsWith('/auth/register')) return _ok(_tokens('01a0-me'));
      if (req.url.path.endsWith('/me')) return _ok(_me());
      return _refuse(404, 'not_found');
    });
    final AuthCubit c = s.cubit();
    await c.verifyCode('123456', phone: _phone);
    await c.completeApiSignUp(name: 'سالم', role: 'customer');
    expect(s.calls(), <String>['POST /api/v1/auth/otp/verify', 'POST /api/v1/auth/register', 'GET /api/v1/me']);
    expect(s.body('/auth/register')['role'], 'customer');
    expect(s.body('/auth/register')['consents'], <String, dynamic>{'terms': termsVersion, 'privacy': privacyPolicyVersion});
    await c.close();
    // And a customer MODEL that somehow carries trade words still issues no B3: the role
    // decides, not the words — B3 refuses a customer (`not_a_contractor`).
    final _Server s2 = _Server(s.handler);
    final AuthCubit c2 = s2.cubit();
    await c2.verifyCode('123456', phone: _phone);
    await c2.completeApiSignUp(model: UserModel.fromJson(<String, dynamic>{'name': 'عميل', 'phone': _phone, 'wasCustomer': true, 'services': <String>['سباكة']}));
    expect(s2.calls().where((String call) => call.contains('/me/services')), isEmpty, reason: 'a customer never calls B3');
    expect(s2.body('/auth/register')['role'], 'customer');
    await c2.close();
  });

  test('the existence check is refused at the SOURCE on the API build, whatever a page does', () async {
    final _Server s = _Server((http.Request req) => _refuse(404, 'not_found'));
    final AuthCubit c = s.cubit();
    await expectLater(c.checkUserExistanceFromCubit(_phone), throwsStateError);
    expect(s.requests, isEmpty, reason: 'no query of any kind was issued');
    await c.close();
  });

  test('a profile write refused AFTER registration is not a failed sign-up, and a refused city does not cost the trades', () async {
    final _Server s = _Server((http.Request req) {
      if (req.url.path.endsWith('/otp/verify')) return _ok(<String, dynamic>{'isNew': true, 'signupToken': 'tkt-3', 'signupValidUntil': '2026-09-23T12:15:00.000Z'});
      if (req.url.path.endsWith('/auth/register')) return _ok(_tokens('01a0-me'));
      if (req.method == 'PATCH') return _refuse(400, 'invalid', <String, dynamic>{'field': 'cityId'});
      if (req.url.path.endsWith('/me/services')) return _ok(_me(role: 'contractor', trades: <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة', 'primary': true}]));
      if (req.url.path.endsWith('/me')) return _ok(_me(role: 'contractor'));
      return _refuse(404, 'not_found');
    });
    final AuthCubit c = s.cubit();
    await c.verifyCode('123456', phone: _phone);
    final UserModel me = await c.completeApiSignUp(model: UserModel.fromJson(<String, dynamic>{'name': 'مؤسسة', 'phone': _phone, 'wasCustomer': false, 'location': 'الخرج', 'services': <String>['سباكة']}));
    expect(me.phone, _phone);
    expect(c.signedInPhone, _phone);
    expect(s.store.writes, 1);
    expect(s.calls().where((String call) => call.startsWith('PATCH')).length, 1, reason: 'B2 was tried once and refused');
    expect(s.calls().where((String call) => call.contains('/me/services')).length, 1, reason: 'the refused city is its own failure: the trades are still saved');
    expect(me.services, <String>['سباكة']);
    expect(me.location, '', reason: 'the city is the one thing left for the profile page');
    await c.close();
  });

  test('a wrong code carries the count, an expired one clears the cooldown, and registering without a ticket is refused by name', () async {
    final _Server s = _Server((http.Request req) => (jsonDecode(req.body) as Map)['code'] == '000000'
        ? _refuse(400, 'wrong_code', <String, dynamic>{'attemptsRemaining': 3})
        : _refuse(400, 'expired'));
    final AuthCubit c = s.cubit();
    expect(await c.verifyCode('000000', phone: _phone), OtpResult.wrongCode);
    expect(c.lastWrongCode?.attemptsRemaining, 3, reason: 'the count A2 sent is kept for the page to say');
    expect(await c.verifyCode('111111', phone: _phone), OtpResult.expired);
    await expectLater(c.completeApiSignUp(name: 'x', role: 'customer'), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'signup_token_invalid')));
    expect(c.describeApiError(const ApiException(429, 'cooldown', extra: <String, dynamic>{'retryAfterSeconds': 30})), contains('30'));
    expect(c.describeApiError(Exception('x')), isNotEmpty);
    await c.close();
  });

  test('a deleted or suspended account (A2\'s account_unavailable) is its own outcome — not a server fault to retry; a 503 still is one', () async {
    final _Server s = _Server((http.Request req) => (jsonDecode(req.body) as Map)['code'] == '123456'
        ? _refuse(403, 'account_unavailable')
        : _refuse(503, 'unavailable'));
    final AuthCubit c = s.cubit();
    expect(await c.verifyCode('123456', phone: _phone), OtpResult.accountUnavailable);
    expect(await c.verifyCode('654321', phone: _phone), OtpResult.serverError);
    await c.close();
  });

  testWidgets('the code page tells a deleted or suspended account «هذا الحساب غير متاح» — it said «تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل»', (WidgetTester t) async {
    final _Server s = _Server((http.Request req) => req.url.path.endsWith('/auth/otp/verify') ? _refuse(403, 'account_unavailable') : _refuse(404, 'not_found'));
    final AuthCubit c = s.cubit();
    t.view.physicalSize = const Size(1200, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: BlocProvider<AuthCubit>.value(value: c, child: const OtpPage(phone: _phone, wasExisted: true)),
      ),
    ));
    await t.pump();
    await t.enterText(find.byType(TextField), '123456');
    await t.pump();
    await t.pump(const Duration(milliseconds: 500));
    expect(s.calls(), <String>['POST /api/v1/auth/otp/verify']);
    expect(find.text('هذا الحساب غير متاح'), findsOneWidget);
    expect(find.text('تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل'), findsNothing);
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 5));
    await c.close();
  });

  testWidgets('the code page says how many tries a wrong code left, as the site does — it said only «الكود الذي أدخلته خاطئ»', (WidgetTester t) async {
    final _Server s = _Server((http.Request req) => req.url.path.endsWith('/auth/otp/verify')
        ? _refuse(400, 'wrong_code', <String, dynamic>{'attemptsRemaining': 3})
        : _refuse(404, 'not_found'));
    final AuthCubit c = s.cubit();
    t.view.physicalSize = const Size(1200, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: BlocProvider<AuthCubit>.value(value: c, child: const OtpPage(phone: _phone, wasExisted: true)),
      ),
    ));
    await t.pump();
    await t.enterText(find.byType(TextField), '000000');
    await t.pump();
    await t.pump(const Duration(milliseconds: 500));
    expect(s.calls(), <String>['POST /api/v1/auth/otp/verify']);
    expect(find.text('الكود الذي أدخلته خاطئ، تبقّت لك 3 محاولات'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 5));
    await c.close();
  });
}
