// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A contact's notice to the contractor (P-34). On an API build a call or a WhatsApp opened from a
// contractor's profile says so to C9 (W-8j) by the contractor's ACCOUNT, signed, and sends nothing
// of the caller — the server writes the notice in its own copy — where the page wrote a notice into
// the contractor's Firestore inbox, which the rules refuse to a build with no Firebase session. On
// a Firebase build the notice is the one the page wrote before. The page tells once per visit, not
// for a guest, not on one's own profile, and nothing to a contractor the build's store cannot
// address; a refusal is reported, never thrown, and the dialler opens regardless.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/each_worker_page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053', _contractorSignIn = '+966552160051';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc71';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

/// The profile C2 answers: the account, and the phone the owner decided to publish.
UserModel _apiProfile() => UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});

/// A Firestore document: the phone is the address, and it carries no account.
UserModel _firestoreDoc() => UserModel.fromJson(<String, dynamic>{'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});

UserModel _me() => UserModel.fromJson(<String, dynamic>{'apiId': '01a0c1d2-0000-7000-8000-00000000cc53', 'name': 'عميل', 'phone': _customer, 'wasCustomer': true});

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A Firestore inbox that records what was written into whose.
class _Inbox implements NotificationsFirestore {
  final List<String> made = <String>[];
  final List<NotificationEvent> events = <NotificationEvent>[];

  @override
  Future<NotificationModel> createEvent({required String recipientPhone, required NotificationEvent event}) async {
    made.add(recipientPhone);
    events.add(event);
    return NotificationModel(
        id: 'n', type: event.type, title: event.title, body: event.body, read: false, createdAt: DateTime.utc(2026, 10, 28));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A lead store whose address rule the test picks — by account (the API's) or by phone
/// (Firestore's) — and which records who it was asked to tell, or refuses.
class _Leads implements LeadNotices {
  _Leads({this.byAccount = true, this.refusal});
  final bool byAccount;
  final Object? refusal;
  final List<String> told = <String>[];
  int asked = 0;

  @override
  bool canTell(UserModel contractor) => byAccount ? contractor.apiId.isNotEmpty : contractor.phone.isNotEmpty;

  @override
  Future<void> contacted(UserModel contractor, UserModel caller) async {
    asked++;
    if (refusal != null) throw refusal!;
    told.add('${byAccount ? contractor.apiId : contractor.phone} by ${caller.phone}');
  }
}

/// The inbox cubit with [leads] as its store, recording any notice the page sends the old way.
class _Told extends NotificationsCubit {
  _Told(LeadNotices leads) : super(notificationsFirestore: _Bell(), usersFirestore: UsersFirestore(), leads: leads);
  final List<String> sent = <String>[];

  @override
  Future<bool> sendEvent({required String recipientPhone, required NotificationEvent event}) async {
    sent.add(recipientPhone);
    return true;
  }
}

/// A review store that addresses nobody: this test is about the contact bar, not the review card.
class _NoHire implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A signed-in viewer whose profile read answers nothing (the page keeps the card it was given).
class _Viewer extends UsersCubit {
  _Viewer(UserModel me) : super(notificationsFirestore: _Bell()) {
    contractorReviews = _NoHire();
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

/// Both contact buttons, call then WhatsApp — one visit. Neither app exists in a test, so each
/// launch fails into its toast, which is let run out.
Future<void> _callThenWhatsApp(WidgetTester tester) async {
  await tester.tap(find.byTooltip('اتصال'));
  await _settle(tester);
  await tester.tap(find.byTooltip('واتساب'));
  await _settle(tester);
  await tester.pump(const Duration(seconds: 6));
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

  test('ADDRESSING: the API tells a contractor by the account, Firestore by the phone; neither by what it lacks', () {
    final LeadNoticesApi api = LeadNoticesApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
        client: MockClient((http.Request req) async => http.Response('', 204))));
    final LeadNoticesFirestore firestore = LeadNoticesFirestore(_Bell());
    expect(<bool>[api.canTell(_apiProfile()), api.canTell(_firestoreDoc())], <bool>[true, false]);
    expect(<bool>[firestore.canTell(_apiProfile()), firestore.canTell(_firestoreDoc())], <bool>[true, true]);
    expect(firestore.canTell(UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'x', 'phone': ''})), isFalse);
  });

  test('FIRESTORE: the notice the page wrote before, into the contractor\'s inbox by phone, the caller as its actor', () async {
    final _Inbox inbox = _Inbox();
    await LeadNoticesFirestore(inbox).contacted(_firestoreDoc(), _me());
    expect(inbox.made, <String>[_contractor]);
    final NotificationEvent e = inbox.events.single;
    final NotificationEvent expected = NotificationEvents.contractorContacted(customerName: 'عميل', customerPhone: _customer, workerPhone: _contractor);
    expect(<Object?>[e.type, e.title, e.body, e.targetType, e.targetId, e.actorPhone],
        <Object?>[expected.type, expected.title, expected.body, expected.targetType, expected.targetId, expected.actorPhone]);
  });

  test('THE CUBIT hands the contractor and the caller to its store; a refusal is reported, never thrown', () async {
    final _Leads leads = _Leads();
    final NotificationsCubit cubit = NotificationsCubit(notificationsFirestore: _Bell(), usersFirestore: UsersFirestore(), leads: leads);
    expect(cubit.canTellContacted(_apiProfile()), isTrue);
    expect(cubit.canTellContacted(_firestoreDoc()), isFalse);
    expect(await cubit.tellContacted(_apiProfile(), _me()), isTrue);
    expect(leads.told, <String>['$_c1 by $_customer']);
    await cubit.close();

    final NotificationsCubit refused = NotificationsCubit(
        notificationsFirestore: _Bell(), usersFirestore: UsersFirestore(), leads: _Leads(refusal: const ApiException(429, 'rate_limited')));
    final List<NotificationsStates> seen = <NotificationsStates>[];
    final sub = refused.stream.listen(seen.add);
    expect(await refused.tellContacted(_apiProfile(), _me()), isFalse);
    await Future<void>.delayed(Duration.zero);
    expect(seen.whereType<NotificationsActionFailureState>().map((NotificationsActionFailureState s) => '${s.operation} ${s.error}'),
        <String>['tellContacted resource-exhausted']);
    await sub.cancel();
    await refused.close();
  });

  test('ON A FIREBASE BUILD the cubit\'s own store writes the notice into the inbox the cubit was given', () async {
    final _Inbox inbox = _Inbox();
    final NotificationsCubit cubit = NotificationsCubit(notificationsFirestore: inbox, usersFirestore: UsersFirestore());
    expect(await cubit.tellContacted(_firestoreDoc(), _me()), isTrue);
    expect(inbox.made, <String>[_contractor]);
    await cubit.close();
  });

  testWidgets('THE PAGE: call then WhatsApp is ONE contact, told through the build\'s store by the account, and nothing is written the old way', (WidgetTester tester) async {
    final _Leads leads = _Leads();
    final _Told bell = _Told(leads);
    await _pump(tester, bell, _Viewer(_me()), _apiProfile());
    await _callThenWhatsApp(tester);
    expect(leads.told, <String>['$_c1 by $_customer']);
    expect(bell.sent, isEmpty, reason: 'a Firestore notice beside C9\'s is two notices — and refused on a build with no Firebase session');
  });

  testWidgets('THE PAGE on a Firebase build tells by the phone, through the same store', (WidgetTester tester) async {
    final _Leads leads = _Leads(byAccount: false);
    final _Told bell = _Told(leads);
    await _pump(tester, bell, _Viewer(_me()), _firestoreDoc());
    await _callThenWhatsApp(tester);
    expect(leads.told, <String>['$_contractor by $_customer']);
    expect(bell.sent, isEmpty);
  });

  testWidgets('THE PAGE tells nobody it cannot address, nobody on their own profile, and nothing for a guest', (WidgetTester tester) async {
    // The API's store, a contractor it cannot address (a Firestore document: no account).
    final _Leads unaddressable = _Leads();
    await _pump(tester, _Told(unaddressable), _Viewer(_me()), _firestoreDoc());
    await _callThenWhatsApp(tester);
    expect(unaddressable.told, isEmpty);

    // One's own profile, by the account: its phone is the contact C2 publishes, and its owner
    // signed in with another number (PRE-2b). No call or WhatsApp is drawn there, and the page's
    // own guard tells nobody if notifyContacted is reached any other way.
    final _Leads self = _Leads();
    userPhone = _contractorSignIn;
    final UserModel owner =
        UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractorSignIn, 'wasCustomer': false});
    await _pump(tester, _Told(self), _Viewer(owner), _apiProfile());
    expect(<int>[find.byTooltip('اتصال').evaluate().length, find.byTooltip('واتساب').evaluate().length], <int>[0, 0]);
    (tester.state(find.byType(EachWorkerPage)) as dynamic).notifyContacted();
    await _settle(tester);
    expect(self.asked, 0);

    // A guest: the buttons ask them to sign in.
    final _Leads guest = _Leads();
    isGuestUser = true;
    userPhone = null;
    await _pump(tester, _Told(guest), _Viewer(_me()), _apiProfile());
    await _callThenWhatsApp(tester);
    expect(guest.told, isEmpty);
    // And the page's own guard, which the buttons' sign-in prompt stands in front of: a guest
    // reaching notifyContacted by any other way tells nobody either, though the cubit still holds
    // a signed-in model from before.
    (tester.state(find.byType(EachWorkerPage)) as dynamic).notifyContacted();
    await _settle(tester);
    expect(guest.asked, 0);
  });

  testWidgets('A REFUSED notice does not stop the call: the page still tries the dialler, and asks no second time in the visit', (WidgetTester tester) async {
    final _Leads leads = _Leads(refusal: const ApiException(0, 'network'));
    final _Told bell = _Told(leads);
    // The launcher's channel, recorded: what the page asked the device to open.
    final List<String> launched = <String>[];
    const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
      if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}'.split(':').first);
      return true;
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
    await _pump(tester, bell, _Viewer(_me()), _apiProfile());
    await _callThenWhatsApp(tester);
    expect(launched, <String>['tel', 'whatsapp'], reason: 'both apps were asked for, the refusal notwithstanding');
    expect(leads.asked, 1);
    expect(bell.sent, isEmpty, reason: 'no fallback to a Firestore notice');
  });
}
