// The cubit's publish and edit through the API's writes (H4d): the database rings the moderators
// there, so the cubit does not; the server's refusal lands on the page's own token.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

Listing _draft({String id = ''}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'حديد تسليح', 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'new',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>['https://x/a.webp'],
      'price': 100, 'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id, uploadIds: const <String?>['01a0c1d2-0000-7000-8000-000000000001']);

/// The API's writes, as the cubit sees them: they tell the moderators themselves.
class _ApiWrites implements ListingsWrites {
  _ApiWrites({this.refuse});
  final ApiException? refuse;
  final List<Listing> published = <Listing>[];
  final List<Listing> updated = <Listing>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  Future<String> publish(Listing listing) async {
    if (refuse != null) throw refuse!;
    published.add(listing);
    return 'L${published.length}';
  }
  @override
  Future<void> updateContent(Listing listing) async {
    if (refuse != null) throw refuse!;
    updated.add(listing);
  }
}

/// Firestore's writes, as today: the cubit rings the bell after them.
class _FirestoreWrites implements ListingsFirestore {
  final List<Listing> published = <Listing>[];
  @override
  bool get moderatorsAreTold => false;
  @override
  Future<String> publish(Listing listing) async { published.add(listing); return 'F${published.length}'; }
  @override
  Future<void> updateContent(Listing listing) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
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

/// `_notifyAdmins` is unawaited by design; let it run before reading the bell.
Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  test('through the API the database tells the moderators (0298), so the cubit does not — and through Firestore it still does', () async {
    final _ApiWrites api = _ApiWrites();
    final _Bell apiBell = _Bell();
    final ListingsCubit viaApi = ListingsCubit(
        listingsFirestore: _FirestoreWrites(), listingsWrites: api, notificationsFirestore: apiBell);
    viaApi.bind(_seller);
    expect(await viaApi.publish(_draft()), 'L1');
    await _settle();
    expect(viaApi.state, isA<ListingsActionSuccessState>());
    expect(api.published.single.uploadIds, <String?>['01a0c1d2-0000-7000-8000-000000000001'],
        reason: 'the uploads ride the listing to the writes');
    expect(await viaApi.resubmit(_draft(id: 'L1')), isTrue);
    await _settle();
    expect(<int>[api.updated.length, apiBell.rang], <int>[1, 0], reason: 'the API build rang the bell the database already rings');

    // CONTROL: the Firestore path, same cubit code, rings it.
    final _FirestoreWrites fs = _FirestoreWrites();
    final _Bell fsBell = _Bell();
    final ListingsCubit viaFirestore = ListingsCubit(listingsFirestore: fs, notificationsFirestore: fsBell);
    viaFirestore.bind(_seller);
    expect(await viaFirestore.publish(_draft()), 'F1');
    await _settle();
    expect(fsBell.rang, 1);
  });

  test('the server\'s refusals land as the page\'s tokens: the eleventh waiting on the sentence the page already has, the rest by their reason', () async {
    Future<String> refusedWith(ApiException e) async {
      final ListingsCubit cubit = ListingsCubit(
          listingsFirestore: _FirestoreWrites(), listingsWrites: _ApiWrites(refuse: e), notificationsFirestore: _Bell());
      cubit.bind(_seller);
      expect(await cubit.publish(_draft()), isNull);
      return (cubit.state as ListingsActionFailureState).error;
    }
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'too_many_pending'})), 'too-many-pending');
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'unknown_unit'})), 'unknown_unit');
    expect(await refusedWith(const ApiException(400, 'validation_failed')), 'validation_failed');
    expect(await refusedWith(const ApiException(0, 'photo_not_uploaded')), 'photo_not_uploaded');
  });
}
