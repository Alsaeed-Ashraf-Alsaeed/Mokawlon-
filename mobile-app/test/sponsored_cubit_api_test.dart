// The sponsored cubit through the API's seams (H4f-2): the database rings the moderators there, so
// the cubit does not; the server's refusal lands by its code; «إعلاناتي» and one of mine whole come
// through the owner seam, with the uploads paired for the form.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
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

SponsoredAd _one({String id = '', List<String?> uploadIds = const <String?>[]}) => SponsoredAd.fromJson(<String, dynamic>{
      'publisherPhone': _publisher, 'publisherName': 'مؤسسة', 'title': 'مؤسسة الإنشاءات الحديثة', 'details': 'خدمات',
      'kind': 'offering', 'contactPhone': '0552170078', 'location': 'الرياض', 'services': <String>['سباكة'], 'price': '١٢٥٠ ريال',
      'images': <String>['https://x/a.webp', 'https://x/b.webp'],
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id, uploadIds: uploadIds);

class _ApiWrites implements SponsoredAdsWrites {
  _ApiWrites({this.refuse});
  final ApiException? refuse;
  final List<SponsoredAd> published = <SponsoredAd>[];
  final List<SponsoredAd> updated = <SponsoredAd>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  Future<String> publish(SponsoredAd ad) async { if (refuse != null) throw refuse!; published.add(ad); return 'A${published.length}'; }
  @override
  Future<void> updateContent(SponsoredAd ad) async { if (refuse != null) throw refuse!; updated.add(ad); }
}

class _Owner implements SponsoredAdsOwnerReads {
  _Owner({this.mine = const <SponsoredAd>[], this.detail});
  final List<SponsoredAd> mine;
  final SponsoredAd? detail;
  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {startAfter, int? limit}) async =>
      SponsoredAdsPage(ads: mine, cursor: null, exhausted: true);
  @override
  Future<SponsoredAd?> fetchMineDetail(String id) async => detail;
}

class _Firestore implements SponsoredAdsFirestore {
  final List<SponsoredAd> published = <SponsoredAd>[];
  @override
  bool get moderatorsAreTold => false;
  @override
  Future<String> publish(SponsoredAd ad) async { published.add(ad); return 'F${published.length}'; }
  @override
  Future<void> updateContent(SponsoredAd ad) async {}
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
}
