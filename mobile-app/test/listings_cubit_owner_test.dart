// The cubit's owner reads through the seam (H4d-2): «عروضي» from whichever store the build reads,
// and one of mine whole before the edit form opens — with the uploads paired to the addresses.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001';

Listing _one({required String id, List<String?> uploadIds = const <String?>[]}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'حديد تسليح', 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'new',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>['https://x/a.webp', 'https://x/b.webp'],
      'price': 100, 'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id, uploadIds: uploadIds);

class _Owner implements ListingsOwnerReads {
  _Owner({this.mine = const <Listing>[], this.detail, this.failDetail = false});
  final List<Listing> mine;
  final Listing? detail;
  final bool failDetail;
  final List<String> asked = <String>[];
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      ListingsPage(listings: mine, cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async {
    asked.add(id);
    if (failDetail) throw StateError('unavailable');
    return detail;
  }
}

class _NeverAsked implements ListingsFirestore {
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) => throw StateError('Firestore was asked for «عروضي» on the API path');
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) => throw StateError('Firestore was asked for the detail on the API path');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Silent implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('«عروضي» comes from the owner seam, and Firestore is not asked', () async {
    final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: _NeverAsked(), listingsOwner: _Owner(mine: <Listing>[_one(id: 'p1'), _one(id: 'p2')]), notificationsFirestore: _Silent());
    cubit.bind(_seller);
    await cubit.loadMine(reset: true);
    final MyListingsState state = cubit.state as MyListingsState;
    expect(state.listings.map((Listing l) => l.id), <String>['p1', 'p2']);
    expect(state.completed, isTrue);
  });

  test('one of mine whole carries the uploads beside the addresses, and the form pairs them; a read that fails is null, not a crash', () async {
    final _Owner owner = _Owner(detail: _one(id: 'p1', uploadIds: const <String?>[_u1, null]));
    final ListingsCubit cubit = ListingsCubit(listingsFirestore: _NeverAsked(), listingsOwner: owner, notificationsFirestore: _Silent());
    cubit.bind(_seller);
    final Listing whole = (await cubit.mineDetail('p1'))!;
    expect(owner.asked, <String>['p1']);
    final List<PickedPhoto> photos = PickedPhoto.paired(whole.images, whole.uploadIds);
    expect(photos.map((PickedPhoto p) => p.url), <String>['https://x/a.webp', 'https://x/b.webp']);
    expect(photos.map((PickedPhoto p) => p.uploadId), <String?>[_u1, null], reason: 'the migrated one has no upload, and says so');

    final ListingsCubit failing = ListingsCubit(listingsFirestore: _NeverAsked(), listingsOwner: _Owner(failDetail: true), notificationsFirestore: _Silent());
    failing.bind(_seller);
    expect(await failing.mineDetail('p1'), isNull);
  });

  test('pairing by position: a Firestore listing has no uploads at all, a short list leaves the rest null', () {
    expect(PickedPhoto.paired(<String>['a', 'b'], null).map((PickedPhoto p) => p.uploadId), <String?>[null, null]);
    expect(PickedPhoto.paired(<String>['a', 'b'], <String?>[_u1]).map((PickedPhoto p) => p.uploadId), <String?>[_u1, null]);
    expect(PickedPhoto.paired(null, <String?>[_u1]), isEmpty);
  });
}
