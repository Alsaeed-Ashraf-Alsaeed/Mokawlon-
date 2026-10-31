// The users cubit's project writes and own-reads through the API's seams (H4g-2): the address the
// API answers is kept on the model; the door tells the applicants there, so the cubit does not,
// while on Firestore the phone still does; a refusal lands by its reason for the form; «طلباتي»
// and one of mine whole come through the owner seam, Firestore not asked.
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552170078', _applicant = '+966552170080';
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';

AskedService _one({String apiId = '', String date = '2026-09-24 10:00:00.000000', List<String?> siteUploadIds = const <String?>[]}) =>
    AskedService.fromJson(<String, dynamic>{
      'customerName': 'سالم', 'customerPhone': _customer, 'serviceDetails': 'تجديد دورتي مياه بالكامل مع تغيير السباكة', 'date': date,
      'location': 'الرياض', 'status': 'pending', 'isOpen': false, 'services': <String>['سباكة'],
      'images': <String>[for (int i = 0; i < siteUploadIds.length; i++) 'https://x/$i.webp'],
      'apiId': apiId, 'siteUploadIds': siteUploadIds,
    });

UserModel _me() => UserModel.fromJson(<String, dynamic>{'name': 'سالم', 'phone': _customer, 'location': 'الرياض'});

class _ApiWrites implements RequestsWrites {
  _ApiWrites({this.refuse});
  final ApiException? refuse;
  final List<AskedService> published = <AskedService>[];
  final List<AskedService> updated = <AskedService>[];
  @override
  bool get applicantsAreTold => true;
  @override
  bool get invitesThemselves => true;
  /// The invitations asked of the store, as `requestId|contractorId`; [invitedBefore] answers false.
  final List<String> invited = <String>[];
  bool invitedBefore = false;
  @override
  Future<bool> invite(AskedService request, UserModel contractor) async {
    if (refuse != null) throw refuse!;
    invited.add('${request.apiId}|${contractor.apiId}');
    return !invitedBefore;
  }
  @override
  Future<String> publish(AskedService request) async {
    if (refuse != null) throw refuse!;
    published.add(request);
    return _id;
  }
  @override
  Future<void> updateContent(AskedService request) async {
    if (refuse != null) throw refuse!;
    updated.add(request);
  }
  /// The lifecycle actions (H4h-3), as `apiId|what`.
  final List<String> actions = <String>[];
  @override
  Future<void> setOpen(AskedService request, {required bool isOpen}) async {
    if (refuse != null) throw refuse!;
    actions.add('${request.apiId}|${isOpen ? 'open' : 'closed'}');
  }
  @override
  Future<void> withdraw(AskedService request) async {
    if (refuse != null) throw refuse!;
    actions.add('${request.apiId}|withdrawn');
  }
  @override
  Future<void> complete(AskedService request, {required String completedAt, String? title}) async {
    if (refuse != null) throw refuse!;
    actions.add('${request.apiId}|completed|$title');
  }
}

class _Owner implements RequestsOwnerReads {
  _Owner({this.mine = const <AskedService>[], this.detail});
  final List<AskedService> mine;
  final AskedService? detail;
  @override
  Future<QueryPage> fetchMine({required String phone, bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all}) async {
    if (!reset) return QueryPage.end;
    return QueryPage(<PageRow>[
      for (final AskedService r in mine) PageRow(id: r.apiId, data: <String, dynamic>{...r.toJson(), 'apiId': r.apiId}),
    ], exhausted: true);
  }
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => id == detail?.apiId ? detail : null;
}

/// The owner seam with the network gone.
class _DownOwner implements RequestsOwnerReads {
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => throw Exception('offline');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Firestore, which the API path must never reach for a project — and which, on its own path,
/// still tells the applicants from the phone.
class _Firestore extends UsersFirestore {
  final List<AskedService> added = <AskedService>[];
  /// How often the cubit set out to tell the applicants: the read of who they
  /// are is the first step of that path, and the only one a test without a
  /// Firebase app can see — the notice itself names `Session.phone`, which
  /// asks Firebase Auth.
  int applicantsAsked = 0;
  /// Every project write this Firestore took, as `date|what` — on the API path it stays empty.
  final List<String> writes = <String>[];
  @override
  Future addAskedService(AskedService askedService) async { added.add(askedService); }
  @override
  Future<void> updateAskedService(AskedService askedService) async {}
  @override
  Future<void> setAskedServiceStatus({required String phone, required String date, required AskedServiceStatus status, String completedAt = ''}) async =>
      writes.add('$date|${status.name}');
  @override
  Future removeAskedService(AskedService askedService) async => writes.add('${askedService.date}|removed');
  @override
  Future editAskedServiceDetails(String currentUserPhone, String askedServiceDate, String newDeatils, {List<String>? images}) async =>
      writes.add('$askedServiceDate|details');
  @override
  Future<void> recordCompletedJob({required String contractorPhone, required String jobId, required String title}) async =>
      writes.add('$jobId|credited');
  @override
  Future<QueryPage> paginateMyAskedServices({required String phone, bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all}) =>
      throw StateError('Firestore was asked for «طلباتي» on the API path');
  @override
  Future<List<ServiceApplication>> fetchAskedServiceApplications({required String customerPhone, required String serviceDate}) async {
    applicantsAsked++;
    return <ServiceApplication>[ServiceApplication.fromJson(<String, dynamic>{'contractorPhone': _applicant, 'contractorName': 'مقاول', 'message': 'عرض'})];
  }
}

/// Firestore with the network gone: the details' edit fails as the SDK fails it.
class _OfflineFirestore extends _Firestore {
  @override
  Future editAskedServiceDetails(String currentUserPhone, String askedServiceDate, String newDeatils, {List<String>? images}) async =>
      throw FirebaseException(plugin: 'cloud_firestore', code: 'unavailable');
}

class _Bell implements NotificationsFirestore {
  int rang = 0;
  @override
  Future<int> createEventForMany({required Iterable<String> recipients, required dynamic event, String? excludePhone}) async {
    rang++;
    return recipients.length;
  }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A context that is never mounted: the cubit's toast has nowhere to go.
class _Ctx implements BuildContext {
  @override
  dynamic noSuchMethod(Invocation invocation) => false;
}

UsersCubit _cubit({RequestsWrites? writes, RequestsOwnerReads? owner, _Bell? bell, _Firestore? firestore}) =>
    UsersCubit(notificationsFirestore: bell ?? _Bell())
      ..usersFirestore = firestore ?? _Firestore()
      ..requestsWrites = writes
      ..requestsOwner = owner
      ..currentUserModel = _me();

void main() {
  test('publish through the API keeps the address the server answered, marks the project pending and lists it in «طلباتي»; Firestore keeps none', () async {
    final _ApiWrites api = _ApiWrites();
    final UsersCubit viaApi = _cubit(writes: api, owner: _Owner());
    final AskedService r = _one(siteUploadIds: const <String?>[_u1]);
    await viaApi.uploadAskedService(r, _Ctx());
    expect(<Object?>[r.apiId, r.status.name, viaApi.myAskedServices.single.apiId, api.published.single.siteUploadIds],
        <Object?>[_id, 'pending', _id, <String?>[_u1]]);

    final _Firestore firestore = _Firestore();
    final UsersCubit viaFirestore = _cubit(firestore: firestore);
    final AskedService f = _one();
    await viaFirestore.uploadAskedService(f, _Ctx());
    expect(<Object?>[f.apiId, firestore.added.length], <Object?>['', 1]);
  });

  test('an edit tells the applicants from the door on the API, so the cubit does not even ask who they are; on Firestore the phone still sets out to', () async {
    final _Bell apiBell = _Bell();
    final _ApiWrites api = _ApiWrites();
    final _Firestore apiSide = _Firestore();
    final UsersCubit viaApi = _cubit(writes: api, owner: _Owner(), bell: apiBell, firestore: apiSide);
    expect(await viaApi.updateAskedServiceFromCubit(_one(apiId: _id), _Ctx()), isTrue);
    expect(<int>[api.updated.length, apiSide.applicantsAsked, apiBell.rang], <int>[1, 0, 0]);

    // The Firestore path reads the applicants, as it always did. The notice that follows
    // names `Session.phone`, which is Firebase Auth's and has no app in a unit test — so the
    // read is the evidence here, and the bell is the API arm's.
    final _Firestore firestore = _Firestore();
    final UsersCubit viaFirestore = _cubit(firestore: firestore);
    expect(await viaFirestore.updateAskedServiceFromCubit(_one(), _Ctx()), isTrue);
    expect(firestore.applicantsAsked, 1);
  });

  test('a refusal lands by its reason, for the form: the edit answers false and says why; a publish throws it and lists nothing', () async {
    final UsersCubit refused = _cubit(
        writes: _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'duplicate_request'})), owner: _Owner());
    expect(await refused.updateAskedServiceFromCubit(_one(apiId: _id), _Ctx()), isFalse);
    expect(refused.lastRequestFailure, 'duplicate_request');
    await expectLater(refused.uploadAskedService(_one(), _Ctx()), throwsA(isA<ApiException>()));
    expect(refused.myAskedServices, isEmpty, reason: 'a refused project was listed as mine');
  });

  test('«طلباتي» through the owner seam, Firestore not asked; one of mine whole for the form, by its API address', () async {
    final _Owner owner = _Owner(
        mine: <AskedService>[_one(apiId: 'a1'), _one(apiId: 'a2', date: '2026-09-23 10:00:00.000000')],
        detail: _one(apiId: 'a1', siteUploadIds: const <String?>[_u1, null]));
    final UsersCubit c = _cubit(writes: _ApiWrites(), owner: owner);
    await c.paginateMyAskedServices(reset: true);
    expect(c.state, isA<MyAskedServices>());
    final MyAskedServices mine = c.state as MyAskedServices;
    expect(mine.askedServices.map((AskedService r) => r.apiId), <String>['a1', 'a2']);
    expect(<Object?>[mine.completed, mine.error], <Object?>[true, null]);
    final AskedService whole = (await c.mineDetail(_one(apiId: 'a1')))!;
    expect(whole.siteUploadIds, <String?>[_u1, null]);
    expect(await c.mineDetail(_one(apiId: 'zz')), isNull);
  });

  test("ONE OF MINE BY THE API'S ID — a notification's link to a project the board does not serve (P-31): through the owner seam; none, or nobody signed in, is null", () async {
    final _Owner owner = _Owner(detail: _one(apiId: 'a1', siteUploadIds: const <String?>[_u1]));
    final UsersCubit c = _cubit(owner: owner);
    expect((await c.mineDetailById('a1'))?.siteUploadIds, <String?>[_u1]);
    expect(await c.mineDetailById('zz'), isNull);
    expect(await c.mineDetailById(''), isNull);
    c.currentUserModel = null;
    expect(await c.mineDetailById('a1'), isNull, reason: 'a guest has no project to open');
    final UsersCubit down = _cubit(owner: _DownOwner());
    expect(await down.mineDetailById('a1'), isNull, reason: 'a read that failed is nothing to open, not a throw out of the tap');
  });

  // ---------------------------------------------------------------- H4h-3

  ServiceApplication approved() =>
      ServiceApplication.fromJson(<String, dynamic>{'contractorPhone': _applicant, 'contractorName': 'مقاول', 'message': 'عرض'});

  test('H4h-3: close, reopen, complete and withdraw go through the seam on the API — Firestore takes no write, and the phone neither reads nor tells anybody', () async {
    final _ApiWrites api = _ApiWrites();
    final _Firestore fs = _Firestore();
    final _Bell bell = _Bell();
    final UsersCubit c = _cubit(writes: api, owner: _Owner(), bell: bell, firestore: fs);
    final AskedService r = _one(apiId: _id);
    expect(await c.setAskedServiceOpenFromCubit(askedService: r, isOpen: false), isTrue);
    expect(await c.setAskedServiceOpenFromCubit(askedService: r, isOpen: true), isTrue);
    // No throw here is itself evidence: the phone's notice to the hire needs the Firebase session,
    // and the API path returns before it (the Firestore arm below shows where it would stop).
    expect(await c.completeAskedServiceFromCubit(askedService: r, approved: approved()), isTrue);
    expect(await c.deleteAskedService(r), isTrue);
    expect(api.actions, <String>[
      '$_id|closed', '$_id|open', '$_id|completed|تجديد دورتي مياه بالكامل مع تغيير السباكة', '$_id|withdrawn',
    ]);
    expect(<Object>[fs.writes, fs.applicantsAsked, bell.rang], <Object>[<String>[], 0, 0],
        reason: 'on the API the doors tell the applicants and the hire (0264, 0300) and credit the job (0256)');
    expect(c.lastRequestFailure, isNull);
  });

  test('H4h-3: on Firestore the four keep their writes, the job is credited, and the phone still sets out to tell', () async {
    final _Firestore fs = _Firestore();
    final UsersCubit c = _cubit(firestore: fs);
    final AskedService r = _one(date: 'D1');
    expect(await c.setAskedServiceOpenFromCubit(askedService: r, isOpen: false), isTrue);
    // THE NOTICE TO THE HIRE: `_notify` reads the Firebase session first, which a unit test has
    // no app for, so on this path the completion stops THERE — after the status and the credit,
    // the proof the phone set out to tell. The API arm above never reaches it.
    await expectLater(c.completeAskedServiceFromCubit(askedService: r, approved: approved()),
        throwsA(predicate((Object e) => '$e'.contains('no-app'))));
    expect(await c.deleteAskedService(r), isTrue);
    expect(fs.writes, <String>['D1|closed', 'D1|completed', '$_customer|D1|credited', 'D1|removed']);
    expect(fs.applicantsAsked, 2, reason: 'the close and the withdrawal each read the applicants to tell them');
  });

  test('H4h-3: a refusal lands by its reason for the page, and nothing moves — a completion with a milestone unpaid', () async {
    final _Firestore fs = _Firestore();
    final UsersCubit c = _cubit(
        writes: _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'plan_unpaid'})),
        owner: _Owner(), firestore: fs);
    final AskedService r = _one(apiId: _id);
    expect(await c.completeAskedServiceFromCubit(askedService: r, approved: approved()), isFalse);
    expect(<Object?>[c.lastRequestFailure, r.status.name, fs.writes], <Object?>['plan_unpaid', 'pending', <String>[]]);
    expect(await c.setAskedServiceOpenFromCubit(askedService: r, isOpen: false), isFalse);
    expect(c.lastRequestFailure, 'plan_unpaid');
    expect(await c.deleteAskedService(r), isFalse);
    expect(c.lastRequestFailure, 'plan_unpaid');
  });

  test('THE SECOND EDIT DOOR (rev, H4g B1): on the API the feed\'s «تعديل التفاصيل» saves the WHOLE project through the seam — details changed, uploads kept — never Firestore', () async {
    final _ApiWrites api = _ApiWrites();
    final _Firestore fs = _Firestore();
    final _Bell bell = _Bell();
    final AskedService whole = _one(apiId: _id, date: 'D2', siteUploadIds: const <String?>[_u1]);
    final UsersCubit c = _cubit(writes: api, owner: _Owner(detail: whole), bell: bell, firestore: fs);
    c.myAskedServices.add(_one(apiId: _id, date: 'D2'));
    expect(await c.editAskedSeriveDetails('D2', 'تجديد ثلاث دورات مياه مع تغيير السباكة والسيراميك'), isTrue);
    final AskedService saved = api.updated.single;
    expect(<Object?>[saved.apiId, saved.serviceDetails, saved.siteUploadIds],
        <Object?>[_id, 'تجديد ثلاث دورات مياه مع تغيير السباكة والسيراميك', <String?>[_u1]]);
    expect(<Object>[fs.writes, fs.applicantsAsked, bell.rang], <Object>[<String>[], 0, 0]);
    expect(c.myAskedServices.single.serviceDetails, 'تجديد ثلاث دورات مياه مع تغيير السباكة والسيراميك');

    // A feed row this build read from Firestore has no API address: refused, and nothing written anywhere.
    final UsersCubit c2 = _cubit(writes: _ApiWrites(), owner: _Owner(detail: whole), firestore: fs);
    c2.askedServices.add(_one(date: 'D3'));
    expect(await c2.editAskedSeriveDetails('D3', 'تفاصيل جديدة كافية للتعديل'), isFalse);
    expect(<Object?>[c2.lastRequestFailure, fs.writes], <Object?>['not_found', <String>[]]);
  });

  test('WHOSE FAILURE (R22-P45-3): a project write Firestore failed is named as Firestore\'s, so the page says no connection — '
      'and the API\'s own `unavailable` stays the API\'s', () async {
    final UsersCubit offline = _cubit(firestore: _OfflineFirestore());
    expect(await offline.editAskedSeriveDetails('D4', 'تفاصيل جديدة كافية للتعديل'), isFalse);
    expect(offline.lastRequestFailure, 'firestore-unavailable');

    final UsersCubit down = _cubit(writes: _ApiWrites(refuse: const ApiException(503, 'unavailable')), owner: _Owner(detail: _one(apiId: _id, date: 'D2')));
    down.myAskedServices.add(_one(apiId: _id, date: 'D2'));
    expect(await down.editAskedSeriveDetails('D2', 'تفاصيل جديدة كافية للتعديل'), isFalse);
    expect(down.lastRequestFailure, 'unavailable');
  });

  test('on Firestore the dialog\'s edit is the document write it always was, and the applicants are read to be told', () async {
    final _Firestore fs = _Firestore();
    final UsersCubit c = _cubit(firestore: fs);
    expect(await c.editAskedSeriveDetails('D4', 'تفاصيل جديدة كافية للتعديل'), isTrue);
    expect(<Object>[fs.writes, fs.applicantsAsked], <Object>[<String>['D4|details'], 1]);
  });

  test('«طلباتي» sorts by the instant, not the string: a project published now, stamped locally, lands above an older one stamped by the server in UTC', () async {
    final UsersCubit c = _cubit(writes: _ApiWrites(), owner: _Owner());
    // 23:00 local on the 24th is after 01:00Z on the 24th in every zone from UTC-12 to UTC+14 — yet as
    // strings it sorts BELOW it, because ' ' (0x20) comes before 'T' (0x54).
    c.myAskedServices.add(_one(apiId: 'older', date: '2026-09-24T01:00:00.000Z'));
    await c.uploadAskedService(_one(date: '2026-09-24 23:00:00.000000'), _Ctx());
    expect(c.myAskedServices.map((AskedService r) => r.date), <String>['2026-09-24 23:00:00.000000', '2026-09-24T01:00:00.000Z']);
    expect(UsersCubit.postedInstant('not a date'), DateTime.fromMillisecondsSinceEpoch(0));
  });
}
