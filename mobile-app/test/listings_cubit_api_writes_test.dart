// The cubit's publish and edit through the API's writes (H4d): the database rings the moderators
// there, so the cubit does not; the server's refusal lands on the page's own token.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';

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
/// or a sale has somewhere to go.
class _Owner implements ListingsOwnerReads {
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

/// Let anything the cubit left unawaited run before reading the result.
Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  test('through the API the database tells the moderators (0298), so the cubit does not — and through Firestore it still does (API)', () async {
    final _ApiWrites api = _ApiWrites();
    final ListingsCubit viaApi = ListingsCubit(listingsWrites: api);
    viaApi.bind(_seller);
    expect(await viaApi.publish(_draft()), 'L1');
    await _settle();
    expect(viaApi.state, isA<ListingsActionSuccessState>());
    expect((viaApi.state as ListingsActionSuccessState).message, 'تم إرسال إعلانك للمراجعة، وسيظهر في السوق بعد اعتماده',
        reason: 'goods D1: a wish is sent as a «إعلان» too, never as an «عرض»');
    expect(api.published.single.uploadIds, <String?>['01a0c1d2-0000-7000-8000-000000000001'],
        reason: 'the uploads ride the listing to the writes');
    expect(await viaApi.resubmit(_draft(id: 'L1')), isTrue);
    await _settle();
    expect(api.updated.length, 1);
  });

  test('the server\'s refusals land as the page\'s tokens: the eleventh waiting on the sentence the page already has, the rest by their reason', () async {
    Future<String> refusedWith(ApiException e) async {
      final ListingsCubit cubit = ListingsCubit(listingsWrites: _ApiWrites(refuse: e));
      cubit.bind(_seller);
      expect(await cubit.publish(_draft()), isNull);
      return (cubit.state as ListingsActionFailureState).error;
    }
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'too_many_pending'})), 'too-many-pending');
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'unknown_unit'})), 'unknown_unit');
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_text_disagrees', 'field': 'price'})), 'price_text_disagrees');
    expect(await refusedWith(const ApiException(400, 'validation_failed')), 'validation_failed');
    expect(await refusedWith(const ApiException(0, 'photo_not_uploaded')), 'photo_not_uploaded');
  });

  test('B7: a refusal that names a field of the body carries it on the failure, for the publish and the edit; one that names none carries none', () async {
    Future<String?> fieldOf(ApiException e, {bool edit = false}) async {
      final ListingsCubit cubit = ListingsCubit(listingsWrites: _ApiWrites(refuse: e));
      cubit.bind(_seller);
      if (edit) {
        expect(await cubit.resubmit(_draft(id: 'L1')), isFalse);
      } else {
        expect(await cubit.publish(_draft()), isNull);
      }
      return (cubit.state as ListingsActionFailureState).field;
    }
    expect(await fieldOf(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'unknown_unit', 'field': 'unitKey'})), 'unitKey');
    expect(await fieldOf(const ApiException(422, 'needs_a_photo', extra: <String, dynamic>{'field': 'uploadIds'})), 'uploadIds');
    expect(await fieldOf(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'offer_not_for_category', 'field': 'offerType'}), edit: true), 'offerType');
    expect(await fieldOf(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_text_disagrees', 'field': 'price'})), 'price');
    expect(await fieldOf(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_text_disagrees', 'field': 'price'}), edit: true), 'price');
    expect(await fieldOf(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'too_many_pending'})), isNull);
    expect(await fieldOf(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'unknown_unit', 'field': ''})), isNull, reason: 'an empty name is no name');
    expect(await fieldOf(const ApiException(0, 'photo_not_uploaded')), isNull);
  });

  test('Goods E6S: a 400 spec_not_whole lands as its own token with the question\'s key, for the publish and the edit, and the page reads one sentence', () async {
    const ApiException refused = ApiException(400, 'spec_not_whole', extra: <String, dynamic>{'field': 'operatingHours'});
    for (final bool edit in <bool>[false, true]) {
      final ListingsCubit cubit = ListingsCubit(listingsWrites: _ApiWrites(refuse: refused));
      cubit.bind(_seller);
      if (edit) {
        expect(await cubit.resubmit(_draft(id: 'L1')), isFalse);
      } else {
        expect(await cubit.publish(_draft()), isNull);
      }
      final ListingsActionFailureState failed = cubit.state as ListingsActionFailureState;
      expect(failed.error, 'spec_not_whole', reason: edit ? 'edit' : 'publish');
      expect(failed.field, 'operatingHours', reason: 'the key the server named rides the failure');
      expect(ListingsCubit.failureText(failed.error, otherwise: 'x'),
          'أحد الحقول الرقمية يقبل رقمًا صحيحًا بلا كسور، راجع الأرقام ثم حاول مرة أخرى');
    }
  });

  test('H4h-1: the seller\'s own actions go through the writes — mark sold, pause, delete — and Firestore is not asked; a refusal lands by its code (API)', () async {
    final _ApiWrites api = _ApiWrites();
    final ListingsCubit cubit = ListingsCubit(listingsWrites: api, listingsOwner: _Owner());
    cubit.bind(_seller);
    expect(await cubit.setAvailability(_draft(id: 'L1'), dealStatus: ListingDealStatus.sold), isTrue);
    expect(await cubit.setAvailability(_draft(id: 'L1'), isActive: false), isTrue);
    expect(api.availability, <String>['L1|null|sold', 'L1|false|null']);
    expect(await cubit.deleteListing(_draft(id: 'L1')), isTrue);
    expect(api.removed, <String>['L1']);
    final ListingsCubit refused = ListingsCubit(
        listingsWrites: _ApiWrites(refuse: const ApiException(404, 'not_found')),
        listingsOwner: _Owner());
    refused.bind(_seller);
    expect(await refused.deleteListing(_draft(id: 'L1')), isFalse);
    expect((refused.state as ListingsActionFailureState).error, 'not_found');
  });

  test('H4i: an edit refused because the gallery changed since the form opened lands as photo_gone, which the form words as «open it again»', () async {
    final ListingsCubit cubit = ListingsCubit(
        listingsWrites: _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'photo_gone'})));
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
      final ListingsCubit cubit = ListingsCubit(listingsWrites: api);
      cubit.bind(_seller);
      final Listing was = Listing.fromJson(<String, dynamic>{..._draft().toJson(), 'status': kept.name}, id: 'L1');
      cubit.mine.add(was);
      expect(await cubit.resubmit(_draft(id: 'L1')), isTrue);
      expect(<Object?>[cubit.mine.length, identical(cubit.mine.single, was), cubit.mine.single.status], <Object?>[1, true, kept],
          reason: '$kept');
      expect((cubit.state as ListingsActionSuccessState).message, 'لم يتغيّر شيء في الإعلان، فبقي كما كان', reason: '$kept');
    }

    final _ApiWrites api = _ApiWrites();
    final ListingsCubit cubit = ListingsCubit(listingsWrites: api);
    cubit.bind(_seller);
    cubit.mine.add(Listing.fromJson(<String, dynamic>{..._draft().toJson(), 'status': 'approved'}, id: 'L1'));
    final Listing edited = _draft(id: 'L1');
    expect(await cubit.resubmit(edited), isTrue);
    expect(<Object?>[identical(cubit.mine.single, edited), cubit.mine.single.status], <Object?>[true, ListingStatus.pending]);
    expect((cubit.state as ListingsActionSuccessState).message, 'تم إرسال التعديل للمراجعة');
  });
}
