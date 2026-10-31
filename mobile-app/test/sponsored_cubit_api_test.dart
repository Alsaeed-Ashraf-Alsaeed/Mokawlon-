// The sponsored cubit through the API's seams (H4f-2): the database rings the moderators there, so
// the cubit does not; the server's refusal lands by its code; «إعلاناتي» and one of mine whole come
// through the owner seam, with the uploads paired for the form.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/sponsored_ads_firestore.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _publisher = '+966552170078';
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001';

SponsoredAd _one({String id = '', List<String?> uploadIds = const <String?>[], String status = 'pending', bool isActive = true,
        String expiresAt = '', String reviewNote = ''}) => SponsoredAd.fromJson(<String, dynamic>{
      'publisherPhone': _publisher, 'publisherName': 'مؤسسة', 'title': 'مؤسسة الإنشاءات الحديثة', 'details': 'خدمات',
      'kind': 'offering', 'contactPhone': '0552170078', 'location': 'الرياض', 'services': <String>['سباكة'], 'price': '١٢٥٠ ريال',
      'images': <String>['https://x/a.webp', 'https://x/b.webp'],
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': expiresAt, 'status': status, 'isActive': isActive,
      'reviewNote': reviewNote,
    }, id: id, uploadIds: uploadIds);

/// Approved, its run over, and switched off by the new backend's sweep (retire_expired_ads, 0100).
SponsoredAd _ended(String id) =>
    _one(id: id, status: 'approved', isActive: false, expiresAt: '2026-09-01 00:00:00.000', reviewNote: 'ملاحظة سابقة');

class _ApiWrites implements SponsoredAdsWrites {
  _ApiWrites({this.refuse});
  final ApiException? refuse;
  final List<SponsoredAd> published = <SponsoredAd>[];
  final List<SponsoredAd> updated = <SponsoredAd>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  bool get showsAccountPhoneWithoutContact => false;
  @override
  Future<String> publish(SponsoredAd ad) async { if (refuse != null) throw refuse!; published.add(ad); return 'A${published.length}'; }
  /// The status I4 answers an edit with: pending, unless a test says the save changed nothing.
  SponsoredAdStatus answer = SponsoredAdStatus.pending;
  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async { if (refuse != null) throw refuse!; updated.add(ad); return answer; }
  final List<String> active = <String>[];
  final List<String> deleted = <String>[];
  @override
  Future<void> setActive({required String id, required bool isActive}) async {
    if (refuse != null) throw refuse!;
    active.add('$id|$isActive');
  }
  @override
  Future<void> delete(String id) async { if (refuse != null) throw refuse!; deleted.add(id); }
  final List<String> renewed = <String>[];
  @override
  bool get renewsByDoor => true;
  @override
  Future<void> renew(String id) async { if (refuse != null) throw refuse!; renewed.add(id); }
}

class _Owner implements SponsoredAdsOwnerReads {
  _Owner({this.mine = const <SponsoredAd>[], this.detail});
  /// What I8 answers now; a test moves it to stand for the server's row moving.
  List<SponsoredAd> mine;
  final SponsoredAd? detail;
  int reads = 0;
  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {startAfter, int? limit}) async {
    reads++;
    return SponsoredAdsPage(ads: <SponsoredAd>[...mine], cursor: null, exhausted: true);
  }
  @override
  Future<SponsoredAd?> fetchMineDetail(String id, {required String phone}) async => detail;
}

class _Firestore implements SponsoredAdsFirestore {
  final List<SponsoredAd> published = <SponsoredAd>[];
  /// The moderator's takedown, which stays here on every build (H4h-1).
  final List<String> deleted = <String>[];
  @override
  Future<void> delete(String id) async { deleted.add(id); }
  @override
  bool get moderatorsAreTold => false;
  @override
  Future<String> publish(SponsoredAd ad) async { published.add(ad); return 'F${published.length}'; }
  final List<SponsoredAd> updated = <SponsoredAd>[];
  Object? refuseUpdate;
  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async { if (refuseUpdate != null) throw refuseUpdate!; updated.add(ad); return SponsoredAdStatus.pending; }
  @override
  bool get renewsByDoor => false;
  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {startAfter, int? limit}) => throw StateError('Firestore was asked for «إعلاناتي» on the API path');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Bell implements NotificationsFirestore {
  int rang = 0;
  @override
  Future<int> createEventForMany({required Iterable<String> recipients, required dynamic event, String? excludePhone}) async { rang++; return recipients.length; }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  test('through the API the database tells the moderators, so the cubit does not; through Firestore it still does', () async {
    final _ApiWrites api = _ApiWrites();
    final _Bell apiBell = _Bell();
    final SponsoredCubit viaApi = SponsoredCubit(adsFirestore: _Firestore(), notificationsFirestore: apiBell, adsWrites: api, adsOwner: _Owner());
    viaApi.bind(_publisher);
    expect(await viaApi.publish(_one(uploadIds: const <String?>[_u1, _u1])), 'A1');
    await _settle();
    expect(viaApi.state, isA<SponsoredActionSuccessState>());
    expect(api.published.single.uploadIds.length, 2);
    expect(await viaApi.resubmit(_one(id: 'A1')), isTrue);
    await _settle();
    expect(<int>[api.updated.length, apiBell.rang], <int>[1, 0]);

    final _Bell fsBell = _Bell();
    final SponsoredCubit viaFirestore = SponsoredCubit(adsFirestore: _Firestore(), notificationsFirestore: fsBell);
    viaFirestore.bind(_publisher);
    expect(await viaFirestore.publish(_one()), 'F1');
    await _settle();
    expect(fsBell.rang, 1);
  });

  test('H4h-1: the publisher\'s own actions go through the writes — switch off, delete — Firestore not asked; a refusal lands by its code', () async {
    final _ApiWrites api = _ApiWrites();
    final _Firestore fs = _Firestore();
    final SponsoredCubit cubit = SponsoredCubit(adsFirestore: fs, notificationsFirestore: _Bell(), adsWrites: api, adsOwner: _Owner());
    cubit.bind(_publisher);
    expect(await cubit.setActive(ad: _one(id: 'a1'), isActive: false), isTrue);
    expect(api.active, <String>['a1|false']);
    expect(await cubit.deleteAd(_one(id: 'a1')), isTrue);
    expect(<List<String>>[api.deleted, fs.deleted], <List<String>>[<String>['a1'], <String>[]]);
    // THE MODERATOR'S TAKEDOWN stays where the queue is read — Firestore — and never reaches I6.
    expect(await cubit.deleteAd(_one(id: 'fsQueueId'), asModerator: true), isTrue);
    expect(<List<String>>[api.deleted, fs.deleted], <List<String>>[<String>['a1'], <String>['fsQueueId']]);
    final SponsoredCubit refused = SponsoredCubit(
        adsFirestore: _Firestore(), notificationsFirestore: _Bell(), adsWrites: _ApiWrites(refuse: const ApiException(404, 'not_found')), adsOwner: _Owner());
    refused.bind(_publisher);
    expect(await refused.deleteAd(_one(id: 'a1')), isFalse);
    expect((refused.state as SponsoredActionFailureState).error, 'not_found');
  });

  test('the server\'s refusals land as their code or reason', () async {
    Future<String> refusedWith(ApiException e) async {
      final SponsoredCubit cubit = SponsoredCubit(adsFirestore: _Firestore(), notificationsFirestore: _Bell(), adsWrites: _ApiWrites(refuse: e), adsOwner: _Owner());
      cubit.bind(_publisher);
      expect(await cubit.publish(_one()), isNull);
      return (cubit.state as SponsoredActionFailureState).error;
    }
    expect(await refusedWith(const ApiException(422, 'too_many_trades', extra: <String, dynamic>{'field': 'tradeIds'})), 'too_many_trades');
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'unknown_trade'})), 'unknown_trade');
    expect(await refusedWith(const ApiException(0, 'photo_not_uploaded')), 'photo_not_uploaded');
  });

  test('«إعلاناتي» through the owner seam, Firestore not asked; one of mine whole pairs the uploads for the form', () async {
    final SponsoredCubit cubit = SponsoredCubit(
        adsFirestore: _Firestore(), notificationsFirestore: _Bell(), adsWrites: _ApiWrites(),
        adsOwner: _Owner(mine: <SponsoredAd>[_one(id: 'a1'), _one(id: 'a2')], detail: _one(id: 'a1', uploadIds: const <String?>[_u1, null])));
    cubit.bind(_publisher);
    await cubit.loadMine(reset: true);
    expect((cubit.state as SponsoredMineState).ads.map((SponsoredAd a) => a.id), <String>['a1', 'a2']);
    final SponsoredAd whole = (await cubit.mineDetail('a1'))!;
    expect(PickedPhoto.paired(whole.images, whole.uploadIds).map((PickedPhoto p) => p.uploadId), <String?>[_u1, null]);
  });

  test('I12 (R22-W13-2): «إعادة النشر» on the API is the renewal door — no edit sent, no bell rung, no list read — and the copy is put as the server leaves the row: in review, switched on, no run, no note', () async {
    final _ApiWrites api = _ApiWrites();
    final _Bell bell = _Bell();
    final _Owner owner = _Owner(mine: <SponsoredAd>[_ended('a1')]);
    final SponsoredCubit cubit = SponsoredCubit(adsFirestore: _Firestore(), notificationsFirestore: bell, adsWrites: api, adsOwner: owner);
    cubit.bind(_publisher);
    await cubit.loadMine(reset: true);
    expect(cubit.mine.single.isExpired, isTrue);
    final List<SponsoredStates> heard = <SponsoredStates>[];
    final StreamSubscription<SponsoredStates> listening = cubit.stream.listen(heard.add);
    addTearDown(listening.cancel);
    expect(await cubit.renew(cubit.mine.single), isNull);
    await _settle();
    expect(<Object>[api.renewed, api.updated.length, bell.rang, owner.reads], <Object>[<String>['a1'], 0, 0, 1]);
    expect(heard.whereType<SponsoredMineState>().length, 1, reason: 'every reader of «إعلاناتي» is told the list changed');
    final SponsoredAd now = (cubit.state as SponsoredMineState).ads.single;
    expect(<Object>[now.status, now.isActive, now.expiresAt, now.reviewNote, now.isExpired],
        <Object>[SponsoredAdStatus.pending, true, '', '', false]);
  });

  test('I12 refused: each cause in its sentence, as the site says it; the two that mean the ad moved under the page — not_renewable and 404 — read the list again (R22-W13-2a-1), every other leaves it', () async {
    Future<(String?, int, SponsoredAdStatus)> refusedWith(ApiException e) async {
      final _Owner owner = _Owner(mine: <SponsoredAd>[_ended('a1')]);
      final SponsoredCubit cubit = SponsoredCubit(
          adsFirestore: _Firestore(), notificationsFirestore: _Bell(), adsWrites: _ApiWrites(refuse: e), adsOwner: owner);
      cubit.bind(_publisher);
      await cubit.loadMine(reset: true);
      // Meanwhile, on the server: renewed from another device, now in review.
      owner.mine = <SponsoredAd>[_one(id: 'a1')];
      final String? said = await cubit.renew(cubit.mine.single);
      return (said, owner.reads, (cubit.state as SponsoredMineState).ads.single.status);
    }

    const String failed = 'تعذر إعادة النشر، حاول مرة أخرى';
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_renewable'})),
        ('هذا الإعلان أُرسل للمراجعة أو لم تنتهِ مدته بعد', 2, SponsoredAdStatus.pending));
    expect(await refusedWith(const ApiException(404, 'not_found')), ('لم يعد هذا الإعلان موجودًا', 2, SponsoredAdStatus.pending));
    for (final String code in <String>['unauthenticated', 'token_expired', 'token_invalid', 'session_revoked', 'unavailable']) {
      expect(await refusedWith(ApiException(code == 'unavailable' ? 503 : 401, code)), (kApiMessages[code], 1, SponsoredAdStatus.approved),
          reason: '$code is said in the API\'s words, and the list is left');
    }
    for (final ApiException e in <ApiException>[
      const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'photo_gone'}),
      const ApiException(400, 'bad_request'),
      const ApiException(500, 'internal'),
      const ApiException(0, 'network'),
    ]) {
      expect(await refusedWith(e), (failed, 1, SponsoredAdStatus.approved), reason: '${e.code}|${e.reason} is the renewal\'s own line');
    }
  });

  test('Firestore has no door: «إعادة النشر» is the edit it always was — the ad as it is, switched on, thirty fresh days, its date and views kept — and the admins are told; a failed write is the renewal\'s line', () async {
    final _Firestore fs = _Firestore();
    final _Bell bell = _Bell();
    final SponsoredCubit cubit = SponsoredCubit(adsFirestore: fs, notificationsFirestore: bell);
    cubit.bind(_publisher);
    final SponsoredAd ad = _ended('f1')..views = 7;
    final DateTime before = DateTime.now();
    expect(await cubit.renew(ad), isNull);
    await _settle();
    final SponsoredAd sent = fs.updated.single;
    expect(<Object>[sent.id, sent.title, sent.isActive, sent.date, sent.views, sent.images, bell.rang],
        <Object>['f1', ad.title, true, ad.date, 7, ad.images, 1]);
    expect(DateTime.parse(sent.expiresAt).difference(before).inDays, kSponsoredAdDurationDays);
    fs.refuseUpdate = StateError('offline');
    expect(await cubit.renew(_ended('f2')), 'تعذر إعادة النشر، حاول مرة أخرى');
  });

  // R22-W13-1: since 0347 an edit that changed nothing keeps the status it had, and I4 answers it. The cubit put
  // the draft — pending — in «إعلاناتي» and said «تم إرسال التعديل للمراجعة» whatever the answer; now a kept status keeps
  // the row as it was and says so, and a changed edit is sent back as before (the control).
  test('AN EDIT THAT CHANGED NOTHING: the announcement keeps its status, «إعلاناتي» keeps its row, and the success says so', () async {
    for (final SponsoredAdStatus kept in <SponsoredAdStatus>[SponsoredAdStatus.approved, SponsoredAdStatus.rejected]) {
      final _ApiWrites api = _ApiWrites()..answer = kept;
      final SponsoredCubit cubit = SponsoredCubit(adsFirestore: _Firestore(), notificationsFirestore: _Bell(), adsWrites: api, adsOwner: _Owner());
      cubit.bind(_publisher);
      final SponsoredAd was = _one(id: 'A1', status: kept.name);
      cubit.mine.add(was);
      expect(await cubit.resubmit(_one(id: 'A1')), isTrue);
      expect(<Object?>[cubit.mine.length, identical(cubit.mine.single, was), cubit.mine.single.status], <Object?>[1, true, kept],
          reason: '$kept');
      expect((cubit.state as SponsoredActionSuccessState).message, 'لم يتغيّر شيء في الإعلان، فبقي كما كان', reason: '$kept');
    }

    final _ApiWrites api = _ApiWrites();
    final SponsoredCubit cubit = SponsoredCubit(adsFirestore: _Firestore(), notificationsFirestore: _Bell(), adsWrites: api, adsOwner: _Owner());
    cubit.bind(_publisher);
    cubit.mine.add(_one(id: 'A1', status: 'approved'));
    final SponsoredAd edited = _one(id: 'A1');
    expect(await cubit.resubmit(edited), isTrue);
    expect(<Object?>[identical(cubit.mine.single, edited), cubit.mine.single.status], <Object?>[true, SponsoredAdStatus.pending]);
    expect((cubit.state as SponsoredActionSuccessState).message, 'تم إرسال التعديل للمراجعة');
  });
}
