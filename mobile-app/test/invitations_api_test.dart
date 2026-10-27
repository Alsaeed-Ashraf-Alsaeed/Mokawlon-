// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A customer's invitation to a contractor to quote on one of their projects (P-35). On an API build
// it is W-8i2's `POST /requests/:id/invitations {contractorId}`, by the two accounts, signed — the
// server keeps it, once per pair and project, ever, and writes the contractor's notice in its own
// copy — where the app wrote a notice into the contractor's Firestore inbox, which the rules refuse
// to a build with no Firebase session: every invitation failed. A note on the device stays the
// first check on both builds, written once the store took it or said it stood. The sheet words
// each answer in the one set it shares with the website's (W-8l), and drops a project that is no
// longer open. On Firestore the invitation is the notice it always was, and a note an earlier
// build wrote still holds.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/request/invite_to_bid_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053', _contractor = '+966552160050';
const String _r1 = '01a0c1d2-0000-7000-8000-00000000aa71', _r2 = '01a0c1d2-0000-7000-8000-00000000aa72';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc71';
const String _d1 = '2026-10-20 10:00:00.000000', _d2 = '2026-10-21 10:00:00.000000';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

AskedService _project({String apiId = _r1, String date = _d1, String details = 'تجديد دورتي مياه بالكامل'}) => AskedService.fromJson(<String, dynamic>{
      'customerName': 'عميل', 'customerPhone': _customer, 'serviceDetails': details, 'date': date, 'location': 'الرياض',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'], 'apiId': apiId,
    });

/// The profile C2 answers: the account, and the published phone.
UserModel _apiContractor() => UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});

/// A Firestore document: the phone is the address.
UserModel _firestoreContractor() => UserModel.fromJson(<String, dynamic>{'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false});

/// W-8i2 as the client sees it: each request recorded, answered by [answer].
class _Server {
  _Server(this.answer);
  final http.Response Function(http.Request) answer;
  final List<http.Request> requests = <http.Request>[];

  RequestsWritesApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '35', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        return answer(req);
      }),
    );
    return RequestsWritesApi(client, PlacesApi(client), TradesApi(client));
  }
}

http.Response _json(int status, Object body) =>
    http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});

http.Response _refusal(int status, Map<String, dynamic> error) => _json(status, <String, dynamic>{'error': error});

/// A store that invites by the account, recording each invitation; [before] answers "stood already".
class _ApiStore implements RequestsWrites {
  _ApiStore({this.before = false, this.refuse});
  final bool before;
  final Object? refuse;
  final List<String> invited = <String>[];

  @override
  bool get invitesThemselves => true;

  @override
  Future<bool> invite(AskedService request, UserModel contractor) async {
    invited.add('${request.apiId}|${contractor.apiId}');
    if (refuse != null) throw refuse!;
    return !before;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The Firestore inbox: what was written into whose.
class _Bell implements NotificationsFirestore {
  final List<String> made = <String>[];
  final List<NotificationEvent> events = <NotificationEvent>[];

  @override
  Future<NotificationModel> createEvent({required String recipientPhone, required NotificationEvent event}) async {
    made.add(recipientPhone);
    events.add(event);
    return NotificationModel(id: 'n', type: event.type, title: event.title, body: event.body, read: false, createdAt: DateTime.utc(2026, 10, 28));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The signed-in customer.
class _Customer extends UsersCubit {
  _Customer(_Bell bell, {RequestsWrites? writes}) : super(notificationsFirestore: bell) {
    usersFirestore = UsersFirestore();
    requestsWrites = writes;
    currentUserModel = UserModel.fromJson(<String, dynamic>{'name': 'عميل', 'phone': _customer, 'wasCustomer': true});
  }

  @override
  String get phone => _customer;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('W-8i2 over the wire', () {
    test('an invitation names the project and the contractor by their accounts, signed, and nothing else; {invited} is the answer', () async {
      final _Server server = _Server((_) => _json(200, <String, dynamic>{'invited': true}));
      expect(await server.api().invite(_project(), _apiContractor()), isTrue);
      final http.Request req = server.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['POST', '/api/v1/requests/$_r1/invitations', 'Bearer acc']);
      expect(jsonDecode(req.body), <String, dynamic>{'contractorId': _c1}, reason: 'no phone, no name, no copy: the server writes the notice');

      final _Server before = _Server((_) => _json(200, <String, dynamic>{'invited': false}));
      expect(await before.api().invite(_project(), _apiContractor()), isFalse);
    });

    test('a project or a contractor this build has no address for asks nothing', () async {
      final _Server server = _Server((_) => _json(200, <String, dynamic>{'invited': true}));
      await expectLater(server.api().invite(_project(apiId: ''), _apiContractor()), throwsA(isA<ApiException>()));
      await expectLater(server.api().invite(_project(), _firestoreContractor()), throwsA(isA<ApiException>()));
      expect(server.requests, isEmpty);
    });

    test('the API\'s store is the invitation itself; Firestore\'s is not — its notice is the phone\'s to write', () {
      expect(_Server((_) => _json(200, <String, dynamic>{})).api().invitesThemselves, isTrue);
      expect(UsersFirestore().invitesThemselves, isFalse);
    });

    test('the route, its body and its refusals are the ones the API declares', () {
      final String routes = File('../backend/api/src/request-routes.ts').readAsStringSync();
      expect(routes, contains("app.post('/api/v1/requests/:id/invitations'"));
      expect(routes, contains("required: ['contractorId']"));
      expect(routes, contains("fail(reply, 404, 'not_found', { field: 'contractorId' })"));
      expect(routes, contains("fail(reply, 429, 'invitation_limit')"));
      final String core = File('../backend/core/src/request-write.ts').readAsStringSync();
      expect(core, contains("return 'not_open'"));
      expect(core, contains("return 'self'"));
    });
  });

  group('THE SHEET\'S SENTENCES', () {
    test('are the one set the website says too, in order (sha256 of the seven joined by a newline: 3fcd0de4…)', () {
      expect(InviteRefusal.sentences, <String>[
        'تم إرسال الدعوة',
        'سبق أن دعوت هذا المقاول لهذا المشروع',
        'هذا المشروع لم يعد مفتوحًا للعروض',
        'هذا المقاول غير متاح حاليًا',
        'لا يمكنك دعوة نفسك',
        'وصلت إلى الحد المسموح من الدعوات، حاول لاحقًا',
        'تعذر إرسال الدعوة، حاول مرة أخرى',
      ]);
    });

    test('each refusal W-8i2 answers, as the client raises it, is worded by its own sentence; only a project gone or closed drops its row', () async {
      Future<InviteRefusal> refusedBy(http.Response r) async {
        try {
          await _Server((_) => r).api().invite(_project(), _apiContractor());
        } catch (e) {
          return InviteRefusal.of(e);
        }
        fail('the invitation was not refused');
      }

      final List<(http.Response, String, bool)> cases = <(http.Response, String, bool)>[
        (_refusal(404, <String, dynamic>{'code': 'not_found'}), 'هذا المشروع لم يعد مفتوحًا للعروض', true),
        (_refusal(409, <String, dynamic>{'code': 'conflict', 'reason': 'not_open'}), 'هذا المشروع لم يعد مفتوحًا للعروض', true),
        (_refusal(404, <String, dynamic>{'code': 'not_found', 'field': 'contractorId'}), 'هذا المقاول غير متاح حاليًا', false),
        (_refusal(409, <String, dynamic>{'code': 'conflict', 'reason': 'self'}), 'لا يمكنك دعوة نفسك', false),
        (_refusal(429, <String, dynamic>{'code': 'invitation_limit'}), 'وصلت إلى الحد المسموح من الدعوات، حاول لاحقًا', false),
        (_refusal(429, <String, dynamic>{'code': 'rate_limited'}), 'تعذر إرسال الدعوة، حاول مرة أخرى', false),
        (_refusal(409, <String, dynamic>{'code': 'conflict', 'reason': 'something_new'}), 'تعذر إرسال الدعوة، حاول مرة أخرى', false),
        (http.Response('upstream', 502), 'تعذر إرسال الدعوة، حاول مرة أخرى', false),
      ];
      for (final (http.Response response, String sentence, bool drops) in cases) {
        final InviteRefusal r = await refusedBy(response);
        expect(<Object>[r.sentence, r.dropsRow], <Object>[sentence, drops], reason: '${response.statusCode} ${response.body}');
      }
      expect(InviteRefusal.of(StateError('no address')).sentence, 'تعذر إرسال الدعوة، حاول مرة أخرى');
    });
  });

  group('THE CUBIT on an API build', () {
    test('invites through the store by the accounts, writes nothing into a Firestore inbox, and notes it on the device', () async {
      final _ApiStore store = _ApiStore();
      final _Bell bell = _Bell();
      final _Customer cubit = _Customer(bell, writes: store);
      expect(await cubit.hasInvited(project: _project(), contractor: _apiContractor()), isFalse);
      expect(await cubit.inviteContractorToBid(askedService: _project(), contractor: _apiContractor()), isTrue);
      expect(store.invited, <String>['$_r1|$_c1']);
      expect(bell.made, isEmpty, reason: 'the server wrote the notice; a Firestore one is refused, and would be two');
      expect(await cubit.hasInvited(project: _project(), contractor: _apiContractor()), isTrue);
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getKeys(), <String>{'invited|$_customer|$_r1|$_c1'});

      // The device's note is the first check: a second tap asks nothing.
      expect(await cubit.inviteContractorToBid(askedService: _project(), contractor: _apiContractor()), isFalse);
      expect(store.invited, hasLength(1));
      // Another project is another invitation.
      expect(await cubit.inviteContractorToBid(askedService: _project(apiId: _r2, date: _d2), contractor: _apiContractor()), isTrue);
      expect(store.invited, <String>['$_r1|$_c1', '$_r2|$_c1']);
    });

    test('an invitation that stood already — from another device — answers false and is noted, so it is not asked again', () async {
      final _ApiStore store = _ApiStore(before: true);
      final _Customer cubit = _Customer(_Bell(), writes: store);
      expect(await cubit.inviteContractorToBid(askedService: _project(), contractor: _apiContractor()), isFalse);
      expect(await cubit.hasInvited(project: _project(), contractor: _apiContractor()), isTrue);
      expect(await cubit.inviteContractorToBid(askedService: _project(), contractor: _apiContractor()), isFalse);
      expect(store.invited, hasLength(1));
    });

    test('a refusal is thrown for the sheet to word, and noted nowhere — the next tap asks again', () async {
      final _ApiStore store = _ApiStore(refuse: const ApiException(429, 'invitation_limit'));
      final _Customer cubit = _Customer(_Bell(), writes: store);
      await expectLater(cubit.inviteContractorToBid(askedService: _project(), contractor: _apiContractor()), throwsA(isA<ApiException>()));
      expect(await cubit.hasInvited(project: _project(), contractor: _apiContractor()), isFalse);
      await expectLater(cubit.inviteContractorToBid(askedService: _project(), contractor: _apiContractor()), throwsA(isA<ApiException>()));
      expect(store.invited, hasLength(2));
    });

    test('a contractor or a project the store cannot address is refused before anything is asked', () async {
      final _ApiStore store = _ApiStore();
      final _Customer cubit = _Customer(_Bell(), writes: store);
      await expectLater(cubit.inviteContractorToBid(askedService: _project(), contractor: _firestoreContractor()), throwsA(isA<StateError>()));
      await expectLater(cubit.inviteContractorToBid(askedService: _project(apiId: ''), contractor: _apiContractor()), throwsA(isA<StateError>()));
      expect(store.invited, isEmpty);
      expect(await cubit.hasInvited(project: _project(), contractor: _firestoreContractor()), isFalse);
    });
  });

  group('THE CUBIT on a Firebase build', () {
    test('the invitation is the notice it always was, into the contractor\'s inbox by phone, noted by the date and the phone', () async {
      final _Bell bell = _Bell();
      final _Customer cubit = _Customer(bell);
      expect(await cubit.inviteContractorToBid(askedService: _project(apiId: ''), contractor: _firestoreContractor()), isTrue);
      expect(bell.made, <String>[_contractor]);
      final NotificationEvent expected = NotificationEvents.invitedToBid(
          customerName: 'عميل', customerPhone: _customer, serviceDate: _d1, projectSummary: 'تجديد دورتي مياه بالكامل', location: 'الرياض');
      final NotificationEvent e = bell.events.single;
      expect(<Object?>[e.type, e.title, e.body, e.targetType, e.targetId, e.actorPhone],
          <Object?>[expected.type, expected.title, expected.body, expected.targetType, expected.targetId, expected.actorPhone]);
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getKeys(), <String>{'invited|$_customer|$_d1|$_contractor'});
      expect(await cubit.inviteContractorToBid(askedService: _project(apiId: ''), contractor: _firestoreContractor()), isFalse);
      expect(bell.made, hasLength(1));
    });

    test('a note an earlier build wrote still holds', () async {
      SharedPreferences.setMockInitialValues(<String, Object>{'invited|$_customer|$_d1|$_contractor': true});
      final _Bell bell = _Bell();
      final _Customer cubit = _Customer(bell);
      expect(await cubit.hasInvited(project: _project(apiId: ''), contractor: _firestoreContractor()), isTrue);
      expect(await cubit.inviteContractorToBid(askedService: _project(apiId: ''), contractor: _firestoreContractor()), isFalse);
      expect(bell.made, isEmpty);
    });
  });

  group('THE SHEET', () {
    Future<void> pumpSheet(WidgetTester tester, _Customer cubit) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Scaffold(body: InviteToBidSheet(cubit: cubit, contractor: _apiContractor())),
        ),
      ));
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('a project invited before is shown as invited, and a project no longer open leaves the sheet while the other stays', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{'invited|$_customer|$_r2|$_c1': true});
      final _ApiStore closed = _ApiStore(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'}));
      final _Customer cubit = _Customer(_Bell(), writes: closed)
        ..myAskedServices = <AskedService>[_project(details: 'المشروع الأول'), _project(apiId: _r2, date: _d2, details: 'المشروع الثاني')];
      await pumpSheet(tester, cubit);
      expect(find.text('تمت الدعوة'), findsOneWidget, reason: 'the second project, noted on this device');
      expect(find.text('ادعُ للتقديم'), findsOneWidget);

      await tester.tap(find.text('ادعُ للتقديم'));
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(closed.invited, <String>['$_r1|$_c1']);
      expect(find.text('المشروع الأول'), findsNothing, reason: 'no longer open: nothing to invite anyone to');
      expect(find.text('المشروع الثاني'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('a refusal that is not the project\'s keeps the row, to be tried again', (WidgetTester tester) async {
      final _ApiStore limited = _ApiStore(refuse: const ApiException(429, 'invitation_limit'));
      final _Customer cubit = _Customer(_Bell(), writes: limited)..myAskedServices = <AskedService>[_project(details: 'المشروع الأول')];
      await pumpSheet(tester, cubit);
      await tester.tap(find.text('ادعُ للتقديم'));
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('المشروع الأول'), findsOneWidget);
      expect(find.text('ادعُ للتقديم'), findsOneWidget, reason: 'not marked invited, and not busy');
      await tester.pump(const Duration(seconds: 5));
    });
  });
}
