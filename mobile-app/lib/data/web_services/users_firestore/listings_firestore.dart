// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
export 'package:real_state/data/api/page.dart' show PageCursor;

import '../../../data.dart';
import '../../marketplace/listing_schema.dart';
import '../../places.dart';
import '../../models/listing_model.dart';

/// One page of listings plus the cursor for the next one.
///
/// The cursor is handed back to the caller rather than cached here — the
/// board, the home strip, «عروضي» and the admin queue are alive at once and
/// walk this collection at different speeds, so each holds its own position.
class ListingsPage {
  const ListingsPage({
    required this.listings,
    required this.cursor,
    required this.exhausted,
    this.truncated = false,
  });

  static const ListingsPage end = ListingsPage(
    listings: <Listing>[],
    cursor: null,
    exhausted: true,
  );

  final List<Listing> listings;

  /// Pass back as `startAfter` to advance. `null` once the end is reached.
  final PageCursor? cursor;

  final bool exhausted;

  /// The read took a limit and no cursor, and came back FULL: rows may exist past it that no read
  /// reaches yet (G12, H9, I8 and D9 take a limit of fifty and no cursor), so the list is not
  /// known to be whole. [exhausted] says no further page can be read; this says the end is not the
  /// end of the owner's rows (rev22, N-c on RUN-ENDED).
  final bool truncated;

  /// The same page with [listings] narrowed, for callers that post-filter.
  /// Keeps the cursor and the verdict intact.
  ListingsPage withListings(List<Listing> filtered) => ListingsPage(
        listings: filtered,
        cursor: cursor,
        exhausted: exhausted,
      );
}

/// Data access for سوق المواد والمعدات at `listings/{id}`.
///
/// ## What it replaces
///
/// `users/{phone}/goods/{date}`, read through a `collectionGroup` query, with
/// the seller in the path rather than in the document and the primary key a
/// raw `DateTime.now().toString()`. Nothing could query by seller, the rules
/// for reads and writes lived in two blocks that could not see each other, and
/// there was no review at all.
///
/// ## The one rule this file exists to keep
///
/// A client may **create** at [ListingStatus.pending] and may edit or retire
/// its own. Moving a listing to `approved` is [decide], refused by
/// `firestore.rules` for anybody but a moderator.
///
/// ## The board's query shape, and why it is exactly this
///
/// `status` always, `offerGroup` always — the offer group is a TAB that
/// changes the page, not a filter on it, and its being always present is what
/// holds `firestore.indexes.json` at fifteen entries for this collection
/// instead of forty-five. Then optionally a place and a category.
///
/// The place is matched with `array-contains` over [Listing.placeTags], one
/// clause that answers a region, a city OR a حي — the district rides the same
/// array as a qualified `d:<city>:<district>` tag, so the finest filter costs
/// exactly what the coarsest costs and needs no index of its own. The category is one leaf
/// key, or a whole group's keys via `whereIn` — capped at ten rather than
/// Firestore's thirty, because an `in` beside an `array-contains` runs one
/// query per value and a materials group has more leaves than a property group
/// does.
///
/// Condition, brand, delivery, the quantity floor and free text are filtered
/// inside the fetched page. A range filter per facet is what would multiply
/// the index file past reason; adding a server-side filter here means adding
/// an index there first.
class ListingsFirestore implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  /// Firestore does not tell the moderators; the cubit writes their inbox after the write.
  @override
  bool get moderatorsAreTold => false;

  ListingsFirestore();

  /// Bound lazily, never in the initializer list — `FirebaseFirestore.instance`
  /// throws before Firebase is initialised.
  CollectionReference<Map<String, dynamic>> get _listings =>
      FirebaseFirestore.instance.collection('listings');

  /// Documents fetched per page.
  static const int pageSize = 15;

  /// What the home strip asks for — paid on every cold start, so it stays
  /// small.
  static const int stripSize = 6;

  /// The admin queue's ceiling. A queue longer than this is a queue nobody is
  /// working, and the page says so rather than paging forever.
  static const int queueLimit = 100;

  /// Writes a new listing and returns its document id.
  ///
  /// Belt and braces over `toJson`: whatever the model was constructed with,
  /// what reaches the collection is pending. The rules pin it as well — and
  /// `views` and the review fields are absent, because the create rule refuses
  /// the write if any of them is present.
  @override
  Future<String> publish(Listing listing) async {
    final Map<String, dynamic> data = listing.toJson();
    data['status'] = ListingStatus.pending.name;
    final DocumentReference<Map<String, dynamic>> ref = _listings.doc();
    await ref.set(data);
    return ref.id;
  }

  /// One page of the public board.
  ///
  /// Liveness is NOT filtered here: expiry cannot share a range slot with the
  /// `date` ordering, so callers over-fetch and drop — the same arrangement
  /// the property board uses.
  @override
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    num? priceMin,
    num? priceMax,
    PageCursor? startAfter,
    int? limit,
  }) {
    Query<Map<String, dynamic>> query = _listings
        .where('status', isEqualTo: ListingStatus.approved.name)
        .where('offerGroup', isEqualTo: offerGroup.name);

    // `placeOrNull` turns the 'الكل' sentinel into "no clause" rather than a
    // search for a city literally named الكل.
    final String? narrowed = AllCities.placeOrNull(place);
    if (narrowed != null) {
      // ONE tag, never two. `arrayContains` takes a single value, and narrowing
      // is the whole point — a حي filter that also matched its city would be a
      // city filter with extra steps. The district tag is qualified by its city
      // (see [Districts.tag]) because حي الرياض is in الجبيل, and an
      // unqualified name would answer every search for the capital.
      query = query.where(
        'placeTags',
        arrayContains: Districts.isDistrictOf(narrowed, district)
            ? Districts.tag(narrowed, district)
            : narrowed,
      );
    }

    if (categories.length == 1) {
      query = query.where('category', isEqualTo: categories.first);
    } else if (categories.isNotEmpty) {
      query = query.where('category', whereIn: categories.take(10).toList());
    }

    if (sort == ListingSort.newest) {
      if (postedAfter != null && postedAfter.isNotEmpty) {
        query = query.where('date', isGreaterThanOrEqualTo: postedAfter);
      }
      query = query.orderBy('date', descending: true);
    } else {
      // «السعر عند الطلب» is stored as 0 and would lead an ascending order; a
      // floor of 1 keeps it out unless a window from zero was asked for.
      query = query.where('price', isGreaterThanOrEqualTo: priceMin ?? 1);
      if (priceMax != null) {
        query = query.where('price', isLessThanOrEqualTo: priceMax);
      }
      query = query.orderBy('price', descending: sort == ListingSort.dearest);
    }

    return _run(query, startAfter: startAfter, limit: limit ?? pageSize);
  }

  /// One page across every offer group, for the home strip — the
  /// `(status, date)` index.
  @override
  Future<ListingsPage> fetchStrip({int? limit}) {
    return _run(
      _listings
          .where('status', isEqualTo: ListingStatus.approved.name)
          .orderBy('date', descending: true),
      limit: limit ?? stripSize,
    );
  }

  /// One seller's own listings, every status, newest first.
  ///
  /// Every status on purpose: this is the page where a seller finds out that
  /// something is still in review or was refused, and reads the reason.
  @override
  Future<ListingsPage> fetchMine(
    String phone, {
    PageCursor? startAfter,
    int? limit,
  }) {
    if (phone.isEmpty) return Future<ListingsPage>.value(ListingsPage.end);
    return _run(
      _listings
          .where('ownerPhone', isEqualTo: phone)
          .orderBy('date', descending: true),
      startAfter: startAfter,
      limit: limit ?? pageSize,
    );
  }

  /// The review queue.
  Future<ListingsPage> fetchByStatus(
    ListingStatus status, {
    PageCursor? startAfter,
    int? limit,
  }) {
    return _run(
      _listings
          .where('status', isEqualTo: status.name)
          .orderBy('date', descending: true),
      startAfter: startAfter,
      limit: limit ?? queueLimit,
    );
  }

  /// One of mine, whole: the document itself — Firestore carries every field and the
  /// addresses, and the owner may read their own row in any state (H4d-2).
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) => fetchOne(id);

  @override
  Future<Listing?> fetchOne(String id) async {
    if (id.isEmpty) return null;
    final DocumentSnapshot<Map<String, dynamic>> doc =
        await _listings.doc(id).get();
    final Map<String, dynamic>? data = doc.data();
    return data == null ? null : Listing.fromJson(data, id: doc.id);
  }

  /// A listing by the URL the old marketplace used.
  ///
  /// `{sellerPhone}__{date}` is what every notification deep link and every
  /// shared link from before the migration carries. Resolved through
  /// `legacySlug`, which is an automatic single-field index and costs no
  /// composite.
  @override
  Future<Listing?> fetchByLegacySlug(String slug) async {
    if (!slug.contains('__')) return null;
    final QuerySnapshot<Map<String, dynamic>> snap =
        await _listings.where('legacySlug', isEqualTo: slug).limit(1).get();
    if (snap.docs.isEmpty) return null;
    final QueryDocumentSnapshot<Map<String, dynamic>> doc = snap.docs.first;
    return Listing.fromJson(doc.data(), id: doc.id);
  }

  /// The seller's own edit. Always returns the listing to review — the rules
  /// refuse a content edit that does not.
  @override
  Future<ListingStatus> updateContent(Listing listing) async {
    final Map<String, dynamic> data = listing.toJson();
    data['status'] = ListingStatus.pending.name;
    data['reviewNote'] = '';
    data['reviewedAt'] = '';
    data['reviewedBy'] = '';
    await _listings.doc(listing.id).update(data);
    return ListingStatus.pending;
  }

  /// Pause, resume, or mark sold. Deliberately does NOT re-enter review —
  /// marking a load of cement sold must not need an admin.
  @override
  Future<void> setAvailability(
    String id, {
    bool? isActive,
    ListingDealStatus? dealStatus,
  }) async {
    final Map<String, dynamic> data = <String, dynamic>{};
    if (isActive != null) data['isActive'] = isActive;
    if (dealStatus != null) data['dealStatus'] = dealStatus.name;
    if (data.isEmpty) return;
    await _listings.doc(id).update(data);
  }

  /// A moderator's decision, and nothing else.
  ///
  /// [reviewedBy] must be the signed-in moderator's own uid: the rules check
  /// `reviewedBy == request.auth.uid`, and `onListingDecided` trusts the field
  /// when it tells the seller.
  Future<void> decide({
    required String id,
    required ListingStatus status,
    required String reviewedBy,
    required String reviewedAt,
    String reviewNote = '',
    String? expiresAt,
  }) async {
    final Map<String, dynamic> data = <String, dynamic>{
      'status': status.name,
      'reviewNote': status == ListingStatus.rejected ? reviewNote : '',
      'reviewedAt': reviewedAt,
      'reviewedBy': reviewedBy,
    };
    // The run rides along on an approval only, counted from the DECISION
    // rather than the submission, so a listing that waited a week in the queue
    // is not a week shorter for it.
    if (status == ListingStatus.approved && expiresAt != null) {
      data['expiresAt'] = expiresAt;
    }
    await _listings.doc(id).update(data);
  }

  @override
  Future<void> remove(String id) => _listings.doc(id).delete();

  /// Counts one opening of the detail page.
  ///
  /// Never throws — a view counter that fails must not cost the reader the
  /// page. Deduplication is the caller's job; `firestore.rules` allows this
  /// one field to move, and only forward.
  Future<void> incrementViews(String id) async {
    try {
      await _listings.doc(id).update(<String, dynamic>{
        'views': FieldValue.increment(1),
      });
    } catch (_) {
      // Deleted between tap and write, or denied — neither worth surfacing.
    }
  }

  Future<ListingsPage> _run(
    Query<Map<String, dynamic>> query, {
    PageCursor? startAfter,
    required int limit,
  }) async {
    Query<Map<String, dynamic>> q = query.limit(limit);
    if (startAfter != null) q = q.startAfterDocument(startAfter.token as DocumentSnapshot<Object?>);
    final QuerySnapshot<Map<String, dynamic>> snap = await q.get();
    final List<Listing> rows = snap.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> d) =>
            Listing.fromJson(d.data(), id: d.id))
        .toList();
    return ListingsPage(
      listings: rows,
      cursor: snap.docs.isEmpty ? null : PageCursor(snap.docs.last),
      exhausted: snap.docs.length < limit,
    );
  }
}
