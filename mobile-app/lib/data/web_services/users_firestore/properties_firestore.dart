// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
export 'package:real_state/data/api/page.dart' show PageCursor;

import '../../../data.dart';
import '../../places.dart';
import '../../models/property_model.dart';
import '../../properties/property_schema.dart';

/// One page of listings plus the cursor for the next one.
///
/// The cursor is handed back to the caller rather than cached on the service —
/// the board, the home strip, "عقاراتي" and the admin queue are alive at the
/// same time and walk this collection at different speeds, so each holds its
/// own position. Same contract as `SponsoredAdsPage`.
class PropertiesPage {
  const PropertiesPage({
    required this.properties,
    required this.cursor,
    required this.exhausted,
    this.truncated = false,
  });

  /// Nothing left to read — and no query was issued to find that out.
  static const PropertiesPage end = PropertiesPage(
    properties: <Property>[],
    cursor: null,
    exhausted: true,
  );

  final List<Property> properties;

  /// Pass back as `startAfter` to advance. `null` once the end is reached.
  final PageCursor? cursor;

  final bool exhausted;

  /// The read took a limit and no cursor, and came back FULL: rows may exist past it that no read
  /// reaches yet (G12, H9, I8 and D9 take a limit of fifty and no cursor), so the list is not
  /// known to be whole. [exhausted] says no further page can be read; this says the end is not the
  /// end of the owner's rows (rev22, N-c on RUN-ENDED).
  final bool truncated;

  /// The same page with [properties] narrowed, for callers that post-filter
  /// (liveness, blocks). Keeps the cursor and the verdict intact.
  PropertiesPage withProperties(List<Property> filtered) => PropertiesPage(
        properties: filtered,
        cursor: cursor,
        exhausted: exhausted,
      );
}

/// Data access for the property listings at `properties/{id}`.
///
/// ## The one rule this file exists to keep
///
/// A client may **create** a document at [PropertyStatus.pending] and may edit
/// or retire its own. Moving a listing to `approved` is [decide], refused by
/// `firestore.rules` for anybody but a moderator — the same asymmetry as the
/// sponsored ads, with an extra stake: the REGA advertisement licence is a
/// required field, and the review queue is where a listing without one stops.
///
/// ## The board's query shape, and why it is exactly this
///
/// The server answers `status` always, `offerGroup` always (the board's
/// primary tab), then optionally a place and a type. The place is matched
/// with `array-contains` against [Property.placeTags] — one clause that
/// answers both a city and a region; see that getter for why the `whereIn`
/// region expansion the rest of the app uses cannot be reused here. The type
/// is one key, or a whole group's keys via `whereIn` (≤13, served by the same
/// composite index as the equality).
///
/// Price and area ranges, room counts and free text are filtered client-side
/// inside the fetched page — a range filter per facet is what would multiply
/// `firestore.indexes.json` past reason. Six composite indexes cover every
/// shape this file issues; adding a filter here means adding an index there
/// first.
class PropertiesFirestore implements PropertiesReads, PropertiesWrites, PropertiesOwnerReads {
  /// Firestore does not tell the moderators; the cubit writes their inbox after the write.
  @override
  bool get moderatorsAreTold => false;

  /// The property page dials the owner's number when no contact was typed.
  @override
  bool get showsAccountPhoneWithoutContact => true;

  /// One of mine, whole: the document itself (H4e-3).
  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) => fetchById(id);

  PropertiesFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never in the initializer list — `FirebaseFirestore.instance`
  /// throws before Firebase is initialised.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  /// Documents fetched per page. Matches `UsersFirestore.pageSize`.
  static const int pageSize = 15;

  /// How many listings the home strip asks for — paid on every cold start of
  /// the home screen, so it stays small. Matches the sponsored strip.
  static const int stripSize = 6;

  CollectionReference<Map<String, dynamic>> get _properties =>
      dB.collection('properties');

  /// Writes a new listing and returns its document id.
  ///
  /// Belt and braces over `toJson`: whatever the model was constructed with,
  /// what reaches the collection is pending. The rules pin it as well.
  @override
  Future<String> publish(Property property) async {
    final Map<String, dynamic> data = property.toJson();
    data['status'] = PropertyStatus.pending.name;
    final DocumentReference<Map<String, dynamic>> doc =
        await _properties.add(data);
    return doc.id;
  }

  /// One page of the public board, newest first.
  ///
  /// [offerGroup] is required by the query design (see the class doc);
  /// [place], [district] and [propertyTypes] narrow further. [place] may be a
  /// city OR a region — `array-contains` over `placeTags` answers both, so
  /// picking عسير reaches a listing filed under أبها. [district] narrows one
  /// rung further through the SAME array and the same one clause, so the
  /// finest filter on the board costs exactly what the coarsest one costs and
  /// needs no index of its own. A district that is not one of [place]'s listed
  /// ones is ignored rather than searched for: it can only be a stale value
  /// left over from a filter whose city has since changed. [propertyTypes] carries one type key
  /// or one group's whole key list — never more than 13, inside Firestore's
  /// 30-combination ceiling alongside the place clause, which costs one.
  ///
  /// Liveness (`isLive`) is NOT filtered here: expiry and the licence clock
  /// cannot share a range slot with the `date` ordering, so callers over-fetch
  /// and drop, exactly as the sponsored strip does.
  ///
  /// [postedAfter] is a `YYYY-MM-DD` cutoff from `PostedSince.cutoff`. It is a
  /// range on `date`, which is already the ordered field, so it rides the same
  /// composite indexes and needs no new one — see `data/posted_since.dart`.
  ///
  /// [sort] picks the ordered field. Under a price order the price range —
  /// [priceMin]/[priceMax] — is a range on that same field and rides the
  /// `…+price` composites; [postedAfter] is then ignored, because Firestore
  /// allows one range field per query and the ordered one owns it. Under the
  /// default date order the price range is applied AFTER the fetch by the
  /// caller, over the page the cursor walked, exactly as area and rooms are.
  @override
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    num? priceMin,
    num? priceMax,
    PageCursor? startAfter,
    int? limit,
  }) {
    Query<Map<String, dynamic>> query = _properties
        .where('status', isEqualTo: PropertyStatus.approved.name)
        .where('offerGroup', isEqualTo: offerGroup.name);
    // `placeOrNull` is what turns the 'الكل' sentinel into "no clause" rather
    // than a search for a city literally named الكل.
    final String? narrowed = AllCities.placeOrNull(place);
    if (narrowed != null) {
      // ONE tag, never two. `arrayContains` takes a single value, and
      // narrowing is the whole point — a حي filter that also matched its city
      // would be a city filter with extra steps. The district tag is qualified
      // by its city (see [Districts.tag]) because حي الرياض is in الجبيل and an
      // unqualified name would answer every search for the capital.
      final String districtTag = Districts.tag(narrowed, district);
      query = query.where(
        'placeTags',
        arrayContains: Districts.isDistrictOf(narrowed, district)
            ? districtTag
            : narrowed,
      );
    }
    if (propertyTypes.length == 1) {
      query = query.where('propertyType', isEqualTo: propertyTypes.first);
    } else if (propertyTypes.isNotEmpty) {
      query = query.where('propertyType', whereIn: propertyTypes.take(30));
    }
    if (sort == PropertySort.newest) {
      if (postedAfter != null && postedAfter.isNotEmpty) {
        query = query.where('date', isGreaterThanOrEqualTo: postedAfter);
      }
      query = query.orderBy('date', descending: true);
    } else {
      // «على السوم» listings store price 0; a price order would rank them
      // first, so a floor of 1 keeps them out unless the caller asked for
      // everything from zero explicitly.
      query = query.where('price', isGreaterThanOrEqualTo: priceMin ?? 1);
      if (priceMax != null) {
        query = query.where('price', isLessThanOrEqualTo: priceMax);
      }
      query = query.orderBy('price', descending: sort == PropertySort.priceDesc);
    }
    return _run(
      query,
      startAfter: startAfter,
      limit: limit ?? pageSize,
    );
  }

  /// One page across every offer group, for the home strip: approved only,
  /// newest first — the `(status, date)` index.
  @override
  Future<PropertiesPage> fetchStrip({int? limit}) {
    return _run(
      _properties
          .where('status', isEqualTo: PropertyStatus.approved.name)
          .orderBy('date', descending: true),
      startAfter: null,
      limit: limit ?? pageSize,
    );
  }

  /// One page for the admin queue. [status] narrows to a single review state;
  /// `null` reads every state — the "الكل" tab.
  Future<PropertiesPage> fetchByStatus({
    PropertyStatus? status,
    PageCursor? startAfter,
    int? limit,
  }) {
    Query<Map<String, dynamic>> query = _properties;
    if (status != null) {
      query = query.where('status', isEqualTo: status.name);
    }
    return _run(
      query.orderBy('date', descending: true),
      startAfter: startAfter,
      limit: limit ?? pageSize,
    );
  }

  /// One page of [phone]'s own listings, whatever their status — this is
  /// where an author finds a rejection and its reason.
  @override
  Future<PropertiesPage> fetchByOwner(
    String phone, {
    PageCursor? startAfter,
    int? limit,
  }) {
    if (phone.trim().isEmpty) {
      return Future<PropertiesPage>.value(PropertiesPage.end);
    }
    return _run(
      _properties
          .where('ownerPhone', isEqualTo: phone)
          .orderBy('date', descending: true),
      startAfter: startAfter,
      limit: limit ?? pageSize,
    );
  }

  /// A single listing by id, or `null` when it is gone. One read by known
  /// path — the notification deep link and the similar-listings tap.
  @override
  Future<Property?> fetchById(String id) async {
    if (id.trim().isEmpty) return null;
    final DocumentSnapshot<Map<String, dynamic>> doc =
        await _properties.doc(id).get();
    final Map<String, dynamic>? data = doc.data();
    if (!doc.exists || data == null) return null;
    return Property.fromJson(data, id: doc.id);
  }

  /// Up to [limit] live listings that look like [property]: same offer group,
  /// same city, same type, excluding itself. Served by the widest composite
  /// index; costs [limit] + 1 reads at most.
  @override
  Future<List<Property>> fetchSimilar(Property property, {int limit = 4}) async {
    if (property.city.trim().isEmpty) return <Property>[];
    final QuerySnapshot<Map<String, dynamic>> snapshot = await _properties
        .where('status', isEqualTo: PropertyStatus.approved.name)
        .where('offerGroup', isEqualTo: property.offerGroup.name)
        // The exact city, through the same index the board uses — a listing's
        // own city is always the first of its `placeTags`.
        .where('placeTags', arrayContains: property.city)
        .where('propertyType', isEqualTo: property.propertyType)
        .orderBy('date', descending: true)
        .limit(limit + 1)
        .get();
    return snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            Property.fromJson(doc.data(), id: doc.id))
        .where((Property p) => p.id != property.id && p.isLive)
        .take(limit)
        .toList();
  }

  /// Records an admin's decision — only the four review fields, so an
  /// approval cannot disturb the author's copy. [note] is cleared on approval
  /// rather than left behind.
  /// [runDays] is how long an approval stays live, counted from the decision
  /// rather than from submission — a listing that waited a week in the queue
  /// is not a week shorter for it. Written as `expiresAt`, which `isLive`
  /// already honours on both clients; the rules let a moderator set it only
  /// alongside a decision or on its own, never with the author's copy.
  Future<void> decide({
    required String id,
    required PropertyStatus status,
    required String adminPhone,
    String note = '',
    int? runDays,
  }) async {
    final DateTime now = DateTime.now();
    await _properties.doc(id).update(<String, dynamic>{
      'status': status.name,
      'reviewNote': status == PropertyStatus.rejected ? note.trim() : '',
      'reviewedAt': now.toString(),
      'reviewedBy': adminPhone,
      if (status == PropertyStatus.approved && runDays != null)
        'expiresAt': now.add(Duration(days: runDays)).toString(),
    });
  }

  /// The author's own pause switch and deal marker — the one write the rules
  /// let an owner make without re-entering review, because neither changes
  /// the content that was approved.
  @override
  Future<void> setOwnerFlags({
    required String id,
    bool? isActive,
    PropertyDealStatus? dealStatus,
  }) async {
    final Map<String, dynamic> data = <String, dynamic>{
      if (isActive != null) 'isActive': isActive,
      if (dealStatus != null) 'dealStatus': dealStatus.name,
    };
    if (data.isEmpty) return;
    await _properties.doc(id).update(data);
  }

  /// Replaces the editable body of a listing and sends it back through
  /// review. An approved listing whose text can be rewritten in place is an
  /// unreviewed listing on the board — re-review is what closes that. Renewal
  /// runs through here too, with a fresh licence: a REGA licence is per
  /// advertisement, so a renewal that reused the old number would be
  /// advertising on a licence that no longer covers it.
  @override
  Future<PropertyStatus> updateContent(Property property) async {
    final Map<String, dynamic> data = property.toJson();
    data['status'] = PropertyStatus.pending.name;
    data['reviewNote'] = '';
    data['reviewedAt'] = '';
    data['reviewedBy'] = '';
    await _properties.doc(property.id).update(data);
    return PropertyStatus.pending;
  }

  /// Removes a listing outright — the author's delete and the admin's
  /// takedown are the same operation.
  @override
  Future<void> delete(String id) async {
    await _properties.doc(id).delete();
  }

  /// Counts one opening of the detail page. Never throws — a view counter
  /// that fails must not cost the reader the page. Deduplication is the
  /// caller's job.
  Future<void> incrementViews(String id) async {
    try {
      await _properties.doc(id).update(<String, dynamic>{
        'views': FieldValue.increment(1),
      });
    } catch (_) {
      // Deleted between tap and write, or denied — neither worth surfacing.
    }
  }

  /// Every approved listing that has a pin, newest first, for the map.
  ///
  /// One bounded read of [limit] documents rather than a paged walk: a map
  /// wants all its pins at once or the clusters lie about how many are there.
  /// Liveness and the pin are filtered after the fetch, as everywhere else —
  /// neither can share a range slot with the `date` ordering. The cap is the
  /// cost ceiling; when the section outgrows it the map moves to a viewport
  /// query, which is a different index and a different day.
  @override
  Future<PinsResult> fetchPins({PropertyOfferGroup? offerGroup, int limit = 500}) async {
    Query<Map<String, dynamic>> query = _properties
        .where('status', isEqualTo: PropertyStatus.approved.name);
    if (offerGroup != null) {
      query = query.where('offerGroup', isEqualTo: offerGroup.name);
    }
    final QuerySnapshot<Map<String, dynamic>> snapshot =
        await query.orderBy('date', descending: true).limit(limit).get();
    final List<Property> pins = snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            Property.fromJson(doc.data(), id: doc.id))
        .where((Property p) => p.isLive && p.lat != null && p.lng != null)
        .toList();
    // The cap here counts DOCUMENTS before the liveness filter, so "full" is
    // the honest signal that more may exist; the API counts pins.
    return PinsResult(pins: pins, truncated: snapshot.docs.length >= limit);
  }

  /// Runs [query] one page at a time. A page shorter than [limit] proves the
  /// end — no `count()` aggregation involved.
  Future<PropertiesPage> _run(
    Query<Map<String, dynamic>> query, {
    required PageCursor? startAfter,
    required int limit,
  }) async {
    Query<Map<String, dynamic>> paged = query.limit(limit);
    if (startAfter != null) paged = paged.startAfterDocument(startAfter.token as DocumentSnapshot<Object?>);

    final QuerySnapshot<Map<String, dynamic>> snapshot = await paged.get();
    if (snapshot.docs.isEmpty) return PropertiesPage.end;

    return PropertiesPage(
      properties: snapshot.docs
          .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
              Property.fromJson(doc.data(), id: doc.id))
          .toList(),
      cursor: PageCursor(snapshot.docs.last),
      exhausted: snapshot.docs.length < limit,
    );
  }
}
