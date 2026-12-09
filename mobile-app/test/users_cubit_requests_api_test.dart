// The users cubit's project writes and own-reads through the API's seams (H4g-2): the address the
// API answers is kept on the model; the door tells the applicants; a refusal
// lands by its reason for the form; «طلباتي» and one of mine whole come through the owner seam.
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552170078', _applicant = '+966552170080';
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';

AskedService _one({String apiId = '', String date = '2026-09-24 10:00:00.000000', List<String?> siteUploadIds = const <String?>[], String status = 'pending'}) =>
    AskedService.fromJson(<String, dynamic>{
      'customerName': 'سالم', 'customerPhone': _customer, 'serviceDetails': 'تجديد دورتي مياه بالكامل مع تغيير السباكة', 'date': date,
      'location': 'الرياض', 'status': status, 'isOpen': false, 'services': <String>['سباكة'],
      'images': <String>[for (int i = 0; i < siteUploadIds.length; i++) 'https://x/$i.webp'],
      'apiId': apiId, 'siteUploadIds': siteUploadIds,
    });

UserModel _me() => UserModel.fromJson(<String, dynamic>{'name': 'سالم', 'phone': _customer, 'location': 'الرياض'});

class _ApiWrites implements RequestsWrites {
  _ApiWrites({this.refuse});
  ApiException? refuse;
  final List<AskedService> published = <AskedService>[];
  final List<AskedService> updated = <AskedService>[];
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
  /// The NEW project's address D4 answers (0511).
  String replacedBy = 'new-id';
  @override
  Future<String> updateContent(AskedService request) async {
    if (refuse != null) throw refuse!;
    updated.add(request);
    return replacedBy;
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
  @override
  Future<void> cancel(AskedService request) async {
    if (refuse != null) throw refuse!;
    actions.add('${request.apiId}|cancelled');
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

/// The owner seam as the server answers it after a replacement: the OLD address answers with the NEW project (the owner's read
/// follows `error.replacedBy` once, requests_owner.dart), the new address with itself; each read recorded.
class _Follows implements RequestsOwnerReads {
  _Follows({required this.oldId, this.replacement, this.old});
  final String oldId;
  final AskedService? replacement, old;
  final List<String> reads = <String>[];
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    reads.add(id);
    return id == oldId ? (replacement ?? old) : (replacement != null && id == replacement!.apiId ? replacement : null);
  }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The owner seam with the network gone.
class _DownOwner implements RequestsOwnerReads {
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => throw Exception('offline');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A context that is never mounted: the cubit's toast has nowhere to go.
class _Ctx implements BuildContext {
  @override
  dynamic noSuchMethod(Invocation invocation) => false;
}

/// Two pages of «طلباتي», the second opening with the first's first row again — what a refused
/// cursor answers (D9 reads its first page instead).
class _Pages implements RequestsOwnerReads {
  _Pages(this.pages);
  final List<List<AskedService>> pages;
  int read = 0;
  @override
  Future<QueryPage> fetchMine({required String phone, bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all}) async {
    if (reset) read = 0;
    if (read >= pages.length) return QueryPage.end;
    final List<AskedService> rows = pages[read++];
    return QueryPage(<PageRow>[
      for (final AskedService r in rows) PageRow(id: r.apiId, data: <String, dynamic>{...r.toJson(), 'apiId': r.apiId}),
    ], exhausted: read >= pages.length);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UsersCubit _cubit({RequestsWrites? writes, RequestsOwnerReads? owner}) =>
    UsersCubit()
      ..requestsWrites = writes
      ..requestsOwner = owner
      ..currentUserModel = _me();

void main() {
  test('publish through the API keeps the address the server answered, marks the project pending and lists it in «طلباتي»', () async {
    final _ApiWrites api = _ApiWrites();
    final UsersCubit viaApi = _cubit(writes: api, owner: _Owner());
    final AskedService r = _one(siteUploadIds: const <String?>[_u1]);
    await viaApi.uploadAskedService(r, _Ctx());
    expect(<Object?>[r.apiId, r.status.name, viaApi.myAskedServices.single.apiId, api.published.single.siteUploadIds],
        <Object?>[_id, 'pending', _id, <String?>[_u1]]);
  });

  test('an edit goes through the seam once; the door tells the applicants', () async {
    final _ApiWrites api = _ApiWrites();
    final UsersCubit viaApi = _cubit(writes: api, owner: _Owner());
    expect(await viaApi.updateAskedServiceFromCubit(_one(apiId: _id), _Ctx()), isTrue);
    expect(api.updated.length, 1);
  });

  test('the refusal kept whole is the LAST edit\'s: a save that lands clears it', () async {
    final _ApiWrites api = _ApiWrites(refuse: const ApiException(400, 'validation_failed', issues: <String>['/details x']));
    final UsersCubit c = _cubit(writes: api, owner: _Owner());
    expect(await c.updateAskedServiceFromCubit(_one(apiId: _id), _Ctx()), isFalse);
    expect(c.lastRequestError?.issues, <String>['/details x']);
    api.refuse = null;
    expect(await c.updateAskedServiceFromCubit(_one(apiId: _id), _Ctx()), isTrue);
    expect(c.lastRequestError, isNull, reason: 'a refusal from before the save that landed is still held');
  });

  test('a refusal lands by its reason, for the form: the edit answers false and says why; a publish throws it and lists nothing', () async {
    final UsersCubit refused = _cubit(
        writes: _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'duplicate_request'})), owner: _Owner());
    expect(await refused.updateAskedServiceFromCubit(_one(apiId: _id), _Ctx()), isFalse);
    expect(refused.lastRequestFailure, 'duplicate_request');
    expect(refused.lastRequestError?.extra['reason'], 'duplicate_request',
        reason: 'the form draws a refusal on the field it names, so it needs the refusal whole (owner, 15 Nov)');
    await expectLater(refused.uploadAskedService(_one(), _Ctx()), throwsA(isA<ApiException>()));
    expect(refused.myAskedServices, isEmpty, reason: 'a refused project was listed as mine');
  });

  test('«طلباتي» through the owner seam; one of mine whole for the form, by its API address', () async {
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

  test('H4h-3: close, reopen, complete and withdraw go through the seam — the doors tell the applicants and the hire (0264, 0300) and credit the job (0256)', () async {
    final _ApiWrites api = _ApiWrites();
    final UsersCubit c = _cubit(writes: api, owner: _Owner());
    final AskedService r = _one(apiId: _id);
    expect(await c.setAskedServiceOpenFromCubit(askedService: r, isOpen: false), isTrue);
    expect(await c.setAskedServiceOpenFromCubit(askedService: r, isOpen: true), isTrue);
    // The door tells the hire itself (0300): the phone sends nothing of its own.
    expect(await c.completeAskedServiceFromCubit(askedService: r, approved: approved()), isTrue);
    expect(await c.deleteAskedService(r), isTrue);
    expect(api.actions, <String>[
      '$_id|closed', '$_id|open', '$_id|completed|تجديد دورتي مياه بالكامل مع تغيير السباكة', '$_id|withdrawn',
    ]);
    expect(c.lastRequestFailure, isNull);
  });

  test('A REOPEN READS THE OFFERS WAITING AGAIN (pathwalk seedT P10, 9 Dec): «مشاريعي» read while the project was closed holds the '
      "server's 0 (D9 counts open projects only); the reopen takes D10's count onto every copy, so «عرضان بانتظار قرارك» is back "
      'at once; a close reads nothing, and a read that fails leaves the count as it was', () async {
    AskedService closedWithZero() => _one(apiId: _id, status: 'closed')..pendingOffersCount = 0;
    final AskedService served = _one(apiId: _id, status: 'open')..pendingOffersCount = 2;
    final _Follows owner = _Follows(oldId: _id, old: served);
    final UsersCubit c = _cubit(writes: _ApiWrites(), owner: owner);
    final AskedService page = closedWithZero(), listed = closedWithZero(), board = closedWithZero();
    c.myAskedServices.add(listed);
    c.askedServices.add(board);
    expect(<Object?>[listed.isOpen, listed.offersWaiting], <Object?>[false, 0], reason: 'CONTROL: closed, and the closed read said 0');
    expect(await c.setAskedServiceOpenFromCubit(askedService: page, isOpen: true), isTrue);
    expect(<int>[page.offersWaiting, listed.offersWaiting, board.offersWaiting], <int>[2, 2, 2]);
    expect(<Object?>[listed.isOpen, owner.reads], <Object?>[true, <String>[_id]]);
    expect(c.state, isA<MyAskedServices>(), reason: '«طلباتي» drawn again with the count');

    expect(await c.setAskedServiceOpenFromCubit(askedService: page, isOpen: false), isTrue);
    expect(owner.reads, <String>[_id], reason: 'a close asks nothing: a closed card shows no offers waiting');

    final UsersCubit down = _cubit(writes: _ApiWrites(), owner: _DownOwner());
    final AskedService kept = closedWithZero();
    down.myAskedServices.add(kept);
    expect(await down.setAskedServiceOpenFromCubit(askedService: kept, isOpen: true), isTrue,
        reason: 'the reopen landed; only the count could not be read');
    expect(<Object?>[kept.isOpen, kept.offersWaiting], <Object?>[true, 0]);
  });

  test('H4h-3: a refusal lands by its reason for the page, and nothing moves — a completion of a project no longer in progress', () async {
    final UsersCubit c = _cubit(
        writes: _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_in_progress'})),
        owner: _Owner());
    final AskedService r = _one(apiId: _id);
    expect(await c.completeAskedServiceFromCubit(askedService: r, approved: approved()), isFalse);
    expect(<Object?>[c.lastRequestFailure, r.status.name], <Object?>['not_in_progress', 'pending']);
    expect(await c.setAskedServiceOpenFromCubit(askedService: r, isOpen: false), isFalse);
    expect(c.lastRequestFailure, 'not_in_progress');
    expect(await c.deleteAskedService(r), isFalse);
    expect(c.lastRequestFailure, 'not_in_progress');
  });

  test('«عدّل وأعد الإرسال» (0511): the form\'s save goes through the seam and answers the NEW project\'s address — the old entry leaves both '
      'lists, the new project (read whole by that address, pending) takes its place, and the cubit hands it to the page that saved', () async {
    const String fresh = '01a0c1d2-0000-7000-8000-00000000bb01';
    final _ApiWrites api = _ApiWrites()..replacedBy = fresh;
    final AskedService made = _one(apiId: fresh, date: '2026-11-23T12:00:00.000Z');
    final UsersCubit c = _cubit(writes: api, owner: _Owner(detail: made));
    final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
    c.myAskedServices.add(old);
    c.askedServices.add(_one(apiId: _id, date: 'D2', status: 'rejected'));
    expect(await c.updateAskedServiceFromCubit(old, _Ctx()), isTrue);
    expect(api.updated, <AskedService>[old], reason: 'sent once, as the form built it');
    expect(<String>[for (final AskedService r in c.myAskedServices) r.apiId], <String>[fresh], reason: 'the old project left, the new took its place');
    expect(c.askedServices, isEmpty, reason: 'the old board entry left; a waiting project is on no board');
    expect(c.lastReplacement?.apiId, fresh);
    expect(c.lastRequestFailure, isNull);
  });

  test('a refused replacement moves nothing: the old project stays in the lists, the page is told by reason (a 409 `edit_locked`, a 429 `replace_limit`)', () async {
    for (final String reason in <String>['edit_locked', 'edit_hired']) {
      final _ApiWrites api = _ApiWrites(refuse: ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
      final UsersCubit c = _cubit(writes: api, owner: _Owner());
      final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
      c.myAskedServices.add(old);
      expect(await c.updateAskedServiceFromCubit(old, _Ctx()), isFalse, reason: reason);
      expect(<Object?>[c.lastRequestFailure, c.myAskedServices.single.apiId, c.lastReplacement], <Object?>[reason, _id, null], reason: reason);
    }
    final UsersCubit limited = _cubit(writes: _ApiWrites(refuse: const ApiException(429, 'replace_limit')), owner: _Owner());
    final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
    limited.myAskedServices.add(old);
    expect(await limited.updateAskedServiceFromCubit(old, _Ctx()), isFalse);
    expect(<Object?>[limited.lastRequestFailure, limited.lastRequestError?.status], <Object?>['replace_limit', 429]);
  });

  test('APP-FAIL-TIMEOUT (0511, LOW-10): a save that WROTE and then timed out is read before the app speaks — the old address answers with its replacement, '
      'so the save is a success: the new project takes its place, the cubit says it was learned by reading; one read, and the failure stays empty', () async {
    const String fresh = '01a0c1d2-0000-7000-8000-00000000bb02';
    // The write reached the server and the answer never came back: the seam records the write, then times out.
    final _ApiWrites api = _ApiWrites(refuse: const ApiException(0, 'network'));
    final _Follows owner = _Follows(oldId: _id, replacement: _one(apiId: fresh, date: '2026-11-23T12:00:00.000Z'));
    final UsersCubit c = _cubit(writes: api, owner: owner);
    final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
    c.myAskedServices.add(old);
    expect(await c.updateAskedServiceFromCubit(old, _Ctx()), isTrue, reason: 'it was sent: the page must not say it failed');
    expect(owner.reads, <String>[_id], reason: 'read once, by the OLD address, before saying anything');
    expect(<Object?>[c.lastReplacement?.apiId, c.lastReplacementRecovered, c.lastRequestFailure], <Object?>[fresh, true, null]);
    expect(<String>[for (final AskedService r in c.myAskedServices) r.apiId], <String>[fresh], reason: 'the old project left, the new took its place');
    // A 5xx is no answer either.
    final UsersCubit down = _cubit(writes: _ApiWrites(refuse: const ApiException(503, 'unavailable')),
        owner: _Follows(oldId: _id, replacement: _one(apiId: fresh)));
    final AskedService old2 = _one(apiId: _id, date: 'D2', status: 'rejected');
    down.myAskedServices.add(old2);
    expect(await down.updateAskedServiceFromCubit(old2, _Ctx()), isTrue);
    expect(down.lastReplacementRecovered, isTrue);
  });

  test('APP-FAIL-TIMEOUT: a save that timed out WITHOUT writing says its own sentence — the old address answers as itself (or nothing), nothing is swapped, '
      'and nothing is claimed', () async {
    for (final AskedService? still in <AskedService?>[_one(apiId: _id, date: 'D2', status: 'rejected'), null]) {
      final _Follows owner = _Follows(oldId: _id, old: still);
      final UsersCubit c = _cubit(writes: _ApiWrites(refuse: const ApiException(0, 'network')), owner: owner);
      final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
      c.myAskedServices.add(old);
      expect(await c.updateAskedServiceFromCubit(old, _Ctx()), isFalse, reason: 'not replaced: the error');
      expect(<Object?>[owner.reads, c.lastRequestFailure, c.lastReplacement, c.lastReplacementRecovered, c.myAskedServices.single.apiId],
          <Object?>[<String>[_id], 'network', null, false, _id]);
    }
  });

  test('EVERY 409 READS AGAIN, NEVER A 429 (0511, LOW-10): `edit_locked` and `edit_hired` read the project once and say their sentence; `replace_limit` reads nothing '
      'and says its own', () async {
    for (final ApiException refusal in const <ApiException>[
      ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'edit_locked'}),
      ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'edit_hired'}),
    ]) {
      final _Follows owner = _Follows(oldId: _id, old: _one(apiId: _id, date: 'D2', status: 'open'));
      final UsersCubit c = _cubit(writes: _ApiWrites(refuse: refusal), owner: owner);
      final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
      c.myAskedServices.add(old);
      expect(await c.updateAskedServiceFromCubit(old, _Ctx()), isFalse, reason: refusal.reason);
      expect(<Object?>[owner.reads, c.lastRequestFailure], <Object?>[<String>[_id], refusal.reason], reason: '${refusal.reason}: one read');
      expect(old.status.name, 'open', reason: '${refusal.reason}: the read moved the copy the page holds to what the server now says');
    }
    final _Follows quiet = _Follows(oldId: _id, old: _one(apiId: _id, date: 'D2', status: 'rejected'));
    final UsersCubit limited = _cubit(writes: _ApiWrites(refuse: const ApiException(429, 'replace_limit')), owner: quiet);
    final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
    limited.myAskedServices.add(old);
    expect(await limited.updateAskedServiceFromCubit(old, _Ctx()), isFalse);
    expect(<Object?>[quiet.reads, limited.lastRequestFailure], <Object?>[<String>[], 'replace_limit'], reason: 'a 429 is a wait: nothing was read');
  });

  test('WHOSE FAILURE (R22-P45-3): the API\'s own `unavailable` is named as the API\'s', () async {
    final UsersCubit down = _cubit(writes: _ApiWrites(refuse: const ApiException(503, 'unavailable')), owner: _Owner(detail: _one(apiId: _id, date: 'D2')));
    final AskedService old = _one(apiId: _id, date: 'D2', status: 'rejected');
    down.myAskedServices.add(old);
    expect(await down.updateAskedServiceFromCubit(old, _Ctx()), isFalse);
    expect(down.lastRequestFailure, 'unavailable');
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

  test('TWO PROJECTS POSTED IN ONE TRANSACTION share the phone and the stamp (the ETL\'s fallback stamp makes the same tie): '
      'each is told from the other by its address — closing one closes it alone, withdrawing one takes it alone off both '
      'lists (rev22, API-ONLY O-4: (customerPhone, date) was Firestore\'s key)', () async {
    const String twin = '01a0c1d2-0000-7000-8000-00000000aa02';
    final AskedService a = _one(apiId: _id), b = _one(apiId: twin);
    expect(<bool>[a.isSameRequest(b), a.isSameRequest(_one(apiId: _id)), _one().isSameRequest(_one())], <bool>[false, true, true],
        reason: 'by address; phone and date only for two rows that name none');
    final UsersCubit c = _cubit(writes: _ApiWrites(), owner: _Owner());
    // Published, both: a request in review cannot be opened (AskedService.isOpen's setter), so twins
    // still «قيد المراجعة» would read closed before anything was closed.
    final AskedService aMine = _one(apiId: _id, status: 'open'), bMine = _one(apiId: twin, status: 'open');
    c.askedServices.addAll(<AskedService>[_one(apiId: _id, status: 'open'), _one(apiId: twin, status: 'open')]);
    c.myAskedServices.addAll(<AskedService>[aMine, bMine]);
    expect(<bool>[for (final AskedService r in <AskedService>[...c.askedServices, ...c.myAskedServices]) r.isOpen], <bool>[true, true, true, true],
        reason: 'CONTROL: all four open before one is closed');
    expect(await c.setAskedServiceOpenFromCubit(askedService: _one(apiId: _id, status: 'open'), isOpen: false), isTrue);
    expect(<bool>[for (final AskedService r in c.askedServices) r.isOpen], <bool>[false, true]);
    expect(<bool>[aMine.isOpen, bMine.isOpen], <bool>[false, true]);
    expect(await c.deleteAskedService(_one(apiId: _id)), isTrue);
    expect(<List<String>>[
      <String>[for (final AskedService r in c.askedServices) r.apiId],
      <String>[for (final AskedService r in c.myAskedServices) r.apiId],
    ], <List<String>>[<String>[twin], <String>[twin]]);
  });

  test('«إلغاء المشروع» (0390): the cancel goes through the seam, and the page\'s copy and every list are then «ملغي» — '
      'closed, with its stamp; a refusal lands by its reason and moves nothing', () async {
    final _ApiWrites api = _ApiWrites();
    final UsersCubit c = _cubit(writes: api, owner: _Owner());
    final AskedService page = _one(apiId: _id)..status = AskedServiceStatus.inProgress;
    final AskedService listed = _one(apiId: _id)..status = AskedServiceStatus.inProgress;
    c.myAskedServices.add(listed);
    expect(await c.cancelAskedServiceFromCubit(page), isTrue);
    expect(api.actions, <String>['$_id|cancelled']);
    expect(<Object?>[page.status, page.isCancelled, page.statusLabel, listed.isCancelled, listed.cancelledAt == page.cancelledAt, c.lastRequestFailure],
        <Object?>[AskedServiceStatus.closed, true, 'ملغي', true, true, null]);

    final UsersCubit refused = _cubit(
        writes: _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_cancellable'})),
        owner: _Owner());
    final AskedService open = _one(apiId: _id)..status = AskedServiceStatus.open;
    expect(await refused.cancelAskedServiceFromCubit(open), isFalse);
    expect(<Object?>[refused.lastRequestFailure, open.status, open.cancelledAt], <Object?>['not_cancellable', AskedServiceStatus.open, '']);
  });

  test('A PROJECT CANCELLED ELSEWHERE (on the site) is read again by its address and becomes «ملغي» here, though its status '
      'was already closed', () async {
    final AskedService gone = _one(apiId: _id)..status = AskedServiceStatus.closed..cancelledAt = '2026-11-09T10:00:00.000Z';
    final UsersCubit c = _cubit(writes: _ApiWrites(), owner: _Owner(detail: gone));
    final AskedService page = _one(apiId: _id)..status = AskedServiceStatus.closed;
    expect(page.isCancelled, isFalse, reason: 'CONTROL: the page\'s copy is not cancelled before the read');
    expect(await c.refreshMyProjectState(page), isTrue);
    expect(<Object>[page.isCancelled, page.cancelledAt], <Object>[true, '2026-11-09T10:00:00.000Z']);
  });

  test('A PROJECT THE SERVER COMPLETED ITSELF (its last stage paid) is read again by its address, and the page\'s copy and '
      'every list take its state — after a refused completion, and on the return from the plan page (rev22, API-ONLY O-5)', () async {
    final AskedService done = _one(apiId: _id)..status = AskedServiceStatus.completed..completedAt = '2026-11-05T10:00:00.000Z';
    final UsersCubit c = _cubit(writes: _ApiWrites(), owner: _Owner(detail: done));
    final AskedService page = _one(apiId: _id)..status = AskedServiceStatus.inProgress;
    final AskedService listed = _one(apiId: _id)..status = AskedServiceStatus.inProgress;
    c.myAskedServices.add(listed);
    expect(await c.refreshMyProjectState(page), isTrue);
    expect(<Object>[page.status, page.completedAt, listed.status], <Object>[AskedServiceStatus.completed, '2026-11-05T10:00:00.000Z', AskedServiceStatus.completed]);
    expect(await c.refreshMyProjectState(page), isFalse, reason: 'nothing moved the second time');
    expect(await _cubit(writes: _ApiWrites(), owner: _DownOwner()).refreshMyProjectState(_one(apiId: _id)), isFalse,
        reason: 'a read that failed moves nothing');
    expect(await c.refreshMyProjectState(_one()), isFalse, reason: 'no address, no read');
  });

  test('«طلباتي» pages on (MINE-CURSOR) and keeps each request once, though a page repeats one', () async {
    final UsersCubit c = _cubit(writes: _ApiWrites(), owner: _Pages(<List<AskedService>>[
      <AskedService>[_one(apiId: 'a1'), _one(apiId: 'a2')],
      <AskedService>[_one(apiId: 'a1'), _one(apiId: 'a3')],
    ]));
    await c.paginateMyAskedServices(reset: true);
    expect(c.myAskedServices.map((AskedService r) => r.apiId), <String>['a1', 'a2', 'a3']);
  });
}
