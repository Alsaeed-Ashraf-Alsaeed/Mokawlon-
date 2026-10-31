// The cubit's publish and edit through the API's writes (H4d): the database rings the moderators
// there, so the cubit does not; the server's refusal lands on the page's own token.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/listings_owner.dart';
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
  /// The status H5 answers an edit with: pending, unless a test says the save changed nothing.
  ListingStatus answer = ListingStatus.pending;
  @override
  Future<ListingStatus> updateContent(Listing listing) async {
    if (refuse != null) throw refuse!;
    updated.add(listing);
    return answer;
  }
  final List<String> availability = <String>[];
  final List<String> removed = <String>[];
  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {
    if (refuse != null) throw refuse!;
    availability.add('$id|$isActive|${dealStatus?.name}');
  }
  @override
  Future<void> remove(String id) async {
    if (refuse != null) throw refuse!;
    removed.add(id);
  }
}

/// «عروضي» after an action: the API's owner reads, so the reload after a pause
/// or a sale has somewhere to go that is not Firestore.
class _Owner implements ListingsOwnerReads {
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

/// Firestore's writes, as today: the cubit rings the bell after them.
class _FirestoreWrites implements ListingsFirestore {
  final List<Listing> published = <Listing>[];
  /// The moderator's takedown, which stays here on every build (H4h-1).
  final List<String> removed = <String>[];
  @override
  bool get moderatorsAreTold => false;
  @override
  Future<String> publish(Listing listing) async { published.add(listing); return 'F${published.length}'; }
  @override
  Future<ListingStatus> updateContent(Listing listing) async => ListingStatus.pending;
  @override
  Future<void> remove(String id) async { removed.add(id); }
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

  test('H4h-1: the seller\'s own actions go through the writes — mark sold, pause, delete — and Firestore is not asked; a refusal lands by its code', () async {
    final _ApiWrites api = _ApiWrites();
    final _FirestoreWrites fs = _FirestoreWrites();
    final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: fs, listingsWrites: api, listingsOwner: _Owner(), notificationsFirestore: _Bell());
    cubit.bind(_seller);
    expect(await cubit.setAvailability(_draft(id: 'L1'), dealStatus: ListingDealStatus.sold), isTrue);
    expect(await cubit.setAvailability(_draft(id: 'L1'), isActive: false), isTrue);
    expect(api.availability, <String>['L1|null|sold', 'L1|false|null']);
    expect(await cubit.deleteListing(_draft(id: 'L1')), isTrue);
    expect(<List<String>>[api.removed, fs.removed], <List<String>>[<String>['L1'], <String>[]]);
    // THE MODERATOR'S TAKEDOWN stays where the queue is read — Firestore, on every build — and
    // never reaches H7, which is the seller's alone and takes only the API's ids.
    expect(await cubit.deleteListing(_draft(id: 'fsQueueId20charsxxxx'), asModerator: true), isTrue);
    expect(<List<String>>[api.removed, fs.removed], <List<String>>[<String>['L1'], <String>['fsQueueId20charsxxxx']]);
    final ListingsCubit refused = ListingsCubit(
        listingsFirestore: _FirestoreWrites(), listingsWrites: _ApiWrites(refuse: const ApiException(404, 'not_found')),
        listingsOwner: _Owner(), notificationsFirestore: _Bell());
    refused.bind(_seller);
    expect(await refused.deleteListing(_draft(id: 'L1')), isFalse);
    expect((refused.state as ListingsActionFailureState).error, 'not_found');
  });

  test('H4i: an edit refused because the gallery changed since the form opened lands as photo_gone, which the form words as «open it again»', () async {
    final ListingsCubit cubit = ListingsCubit(listingsFirestore: _FirestoreWrites(),
        listingsWrites: _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'photo_gone'})),
        notificationsFirestore: _Bell());
    cubit.bind(_seller);
    expect(await cubit.resubmit(_draft(id: 'L1')), isFalse);
    final String token = (cubit.state as ListingsActionFailureState).error;
    expect(token, 'photo_gone');
    expect(kApiMessages[token], contains('افتحه من جديد'), reason: 'the form shows kApiMessages[token]; a missing sentence is the generic line');
  });

  // R22-W13-1: since 0347 an edit that changed nothing keeps the status it had, and H5 answers it. The cubit put
  // the draft — pending — in «عروضي» and said «تم إرسال التعديل للمراجعة» whatever the answer; now a kept status keeps
  // the row as it was and says so, and a changed edit is sent back as before (the control).
  test('AN EDIT THAT CHANGED NOTHING: the listing keeps its status, «عروضي» keeps its row, and the success says so', () async {
    for (final ListingStatus kept in <ListingStatus>[ListingStatus.approved, ListingStatus.rejected]) {
      final _ApiWrites api = _ApiWrites()..answer = kept;
      final ListingsCubit cubit = ListingsCubit(listingsFirestore: _FirestoreWrites(), listingsWrites: api, notificationsFirestore: _Bell());
      cubit.bind(_seller);
      final Listing was = Listing.fromJson(<String, dynamic>{..._draft().toJson(), 'status': kept.name}, id: 'L1');
      cubit.mine.add(was);
      expect(await cubit.resubmit(_draft(id: 'L1')), isTrue);
      expect(<Object?>[cubit.mine.length, identical(cubit.mine.single, was), cubit.mine.single.status], <Object?>[1, true, kept],
          reason: '$kept');
      expect((cubit.state as ListingsActionSuccessState).message, 'لم يتغيّر شيء في العرض، فبقي كما كان', reason: '$kept');
    }

    final _ApiWrites api = _ApiWrites();
    final ListingsCubit cubit = ListingsCubit(listingsFirestore: _FirestoreWrites(), listingsWrites: api, notificationsFirestore: _Bell());
    cubit.bind(_seller);
    cubit.mine.add(Listing.fromJson(<String, dynamic>{..._draft().toJson(), 'status': 'approved'}, id: 'L1'));
    final Listing edited = _draft(id: 'L1');
    expect(await cubit.resubmit(edited), isTrue);
    expect(<Object?>[identical(cubit.mine.single, edited), cubit.mine.single.status], <Object?>[true, ListingStatus.pending]);
    expect((cubit.state as ListingsActionSuccessState).message, 'تم إرسال التعديل للمراجعة');
  });
}
