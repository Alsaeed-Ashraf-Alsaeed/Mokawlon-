// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A contact's notice to the contractor (P-34), C9. The API and the cubit keep the door: a contact is
// said by the contractor's ACCOUNT, signed, and sends nothing of the caller — the server writes the
// notice in its own copy; a refusal is reported, never thrown. The PROFILE PAGE no longer calls it
// (owner, 10 Nov 2026: contact is through the app only — no call and no WhatsApp between users, so
// there is no dial to announce): the page draws neither button and tells nobody.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/lead_notices.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053', _contractorSignIn = '+966552160051';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc71';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

/// The profile C2 answers: the account, and the phone the owner decided to publish.
UserModel _apiProfile() => UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});

/// A profile with no account: the phone alone, which the API cannot address.
UserModel _noAccount() => UserModel.fromJson(<String, dynamic>{'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});

UserModel _me() => UserModel.fromJson(<String, dynamic>{'apiId': '01a0c1d2-0000-7000-8000-00000000cc53', 'name': 'عميل', 'phone': _customer, 'wasCustomer': true});

/// A lead store that addresses a contractor by account, as the API's, and records who it was
/// asked to tell, or refuses.
class _Leads implements LeadNotices {
  _Leads({this.refusal});
  final Object? refusal;
  final List<String> told = <String>[];
  int asked = 0;

  @override
  bool canTell(UserModel contractor) => contractor.apiId.isNotEmpty;

  @override
  Future<void> contacted(UserModel contractor, UserModel caller) async {
    asked++;
    if (refusal != null) throw refusal!;
    told.add('${contractor.apiId} by ${caller.phone}');
  }
}

/// The inbox cubit with [leads] as its store.
class _Told extends NotificationsCubit {
  _Told(LeadNotices leads) : super(leads: leads);
}

/// A review store that addresses nobody: this test is about the contact bar, not the review card.
class _NoHire implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The viewer hired this contractor once (B7 answers a standing): the profile's «مراسلة» is theirs (the owner, 8 Dec 2026: «only after the
/// customer has hired the contrctor show hte button»).
/// The page asks, and the customer never hired this contractor (B7 answers no standing): no «مراسلة» (8 Dec 2026). Unlike [_NoHire], the
/// question is asked and answered, so the bar is hidden by the answer and not by a question never put.
class _NeverHired extends _NoHire {
  @override
  bool canAsk(UserModel contractor) => true;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => null;
}

class _Hired extends _NoHire {
  @override
  bool canAsk(UserModel contractor) => true;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => const HireStanding(project: 'p-hired');
}

/// A signed-in viewer whose profile read answers nothing (the page keeps the card it was given). [hired]: true, they hired this contractor;
/// false, asked and never; null, nobody the store can ask about.
class _Viewer extends UsersCubit {
  _Viewer(UserModel me, {bool? hired}) : super() {
    contractorReviews = switch (hired) { true => _Hired(), false => _NeverHired(), null => _NoHire() };
    currentUserModel = me;
  }

  @override
  String get phone => currentUserModel?.phone ?? '';

  @override
  Future<UserModel?> loadProfile(String address) async => null;

  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async => ReviewsPage.end;
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, _Told bell, UsersCubit viewer, UserModel worker) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>.value(
    value: bell,
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(value: viewer, child: EachWorkerPage(worker: worker)),
        ),
      ),
    ),
  ));
  await _settle(tester);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  test('C9: a contact is said by the contractor\'s ACCOUNT in the path, signed, with nothing of the caller in the body', () async {
    final List<http.Request> requests = <http.Request>[];
    final LeadNoticesApi api = LeadNoticesApi(ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        return http.Response('', 204);
      }),
    ));
    await api.contacted(_apiProfile(), _me());
    expect(requests, hasLength(1));
    expect(requests.single.method, 'POST');
    expect(requests.single.url.path, '/api/v1/contractors/$_c1/contacted');
    expect(requests.single.headers['authorization'], 'Bearer acc');
    expect(jsonDecode(requests.single.body), <String, dynamic>{},
        reason: 'the caller is the bearer, and the copy is the server\'s: no name, no phone');
  });

  test('C9\'s path is the one the API declares', () {
    final String routes = File('../backend/api/src/social-routes.ts').readAsStringSync();
    expect(routes, contains("app.post('/api/v1/contractors/:id/contacted'"));
  });

  test('ADDRESSING: the API tells a contractor by the account, never one without', () {
    final LeadNoticesApi api = LeadNoticesApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        client: MockClient((http.Request req) async => http.Response('', 204))));
    expect(<bool>[api.canTell(_apiProfile()), api.canTell(_noAccount())], <bool>[true, false]);
  });

  test('THE CUBIT hands the contractor and the caller to its store; a refusal is reported, never thrown', () async {
    final _Leads leads = _Leads();
    final NotificationsCubit cubit = NotificationsCubit(leads: leads);
    expect(cubit.canTellContacted(_apiProfile()), isTrue);
    expect(cubit.canTellContacted(_noAccount()), isFalse);
    expect(await cubit.tellContacted(_apiProfile(), _me()), isTrue);
    expect(leads.told, <String>['$_c1 by $_customer']);
    await cubit.close();

    final NotificationsCubit refused = NotificationsCubit(
        leads: _Leads(refusal: const ApiException(429, 'rate_limited')));
    final List<NotificationsStates> seen = <NotificationsStates>[];
    final sub = refused.stream.listen(seen.add);
    expect(await refused.tellContacted(_apiProfile(), _me()), isFalse);
    await Future<void>.delayed(Duration.zero);
    expect(seen.whereType<NotificationsActionFailureState>().map((NotificationsActionFailureState s) => '${s.operation} ${s.error}'),
        <String>['tellContacted resource-exhausted']);
    await sub.cancel();
    await refused.close();
  });

  testWidgets('THE PAGE draws «مراسلة» to a customer who hired the contractor (8 Dec 2026) and no call or WhatsApp to anyone, and tells C9 '
      'nothing, signed in, as a guest, or on one\'s own profile', (WidgetTester tester) async {
    final _Leads leads = _Leads();
    List<int> bar() =>
        <int>[find.text('مراسلة').evaluate().length, find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length];
    await _pump(tester, _Told(leads), _Viewer(_me(), hired: true), _apiProfile());
    expect(bar(), <int>[1, 0, 0], reason: 'hired');
    expect(leads.asked, 0);
    await _pump(tester, _Told(leads), _Viewer(_me(), hired: false), _apiProfile());
    expect(bar(), <int>[0, 0, 0], reason: 'never hired: no bar');
    expect(leads.asked, 0);

    isGuestUser = true;
    userPhone = null;
    await _pump(tester, _Told(leads), _Viewer(_me()), _apiProfile());
    expect(<int>[find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length], <int>[0, 0], reason: 'a guest');

    isGuestUser = false;
    userPhone = _contractorSignIn;
    final UserModel owner =
        UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractorSignIn, 'wasCustomer': false});
    await _pump(tester, _Told(leads), _Viewer(owner), _apiProfile());
    expect(<int>[find.text('مراسلة').evaluate().length, find.byTooltip('اتصال').evaluate().length], <int>[0, 0], reason: 'one\'s own profile');
    expect(leads.asked, 0);
  });
}
