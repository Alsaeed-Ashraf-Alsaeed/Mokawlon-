// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/web_services/users_firestore/reviews_firestore.dart';
import 'package:real_state/data/api/page.dart';
export 'package:real_state/data/api/page.dart' show PageRow, QueryPage, PageCursor;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/data/models/json_parsing.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/data/models/service_application_model.dart';

import '../../models/comment_model.dart';
import '../../models/company_model.dart';
import '../../models/good_model.dart';
import '../../models/hire_record.dart';
import '../../models/idea_model.dart';
import '../../models/rate__model.dart';

/// Pagination position for one specific query shape.
///
/// Cursor state used to be a handful of instance fields on [UsersFirestore]
/// (`lastWorkerDocSnap`, `lastGoodDocSnap`, ...), shared by every screen. Two
/// list screens alive at once — the workers list and the workers-by-rating
/// list, say — trampled each other's cursor and produced skipped or duplicated
/// pages, each of them a billed read. One cursor per query shape fixes that.
class _QueryCursor {
  DocumentSnapshot? lastDoc;

  /// Set once the server has nothing more to give, so repeated scroll events at
  /// the bottom of a list stop issuing queries entirely.
  bool exhausted = false;

  void reset() {
    lastDoc = null;
    exhausted = false;
  }
}

/// A [PageRow] from a Firestore document: its id, its payload, and the ids of
/// the documents above it — outermost first — for the two feeds whose parent
/// identity survives a collection-group query only in the path.
///
/// A document whose payload is not a map (a deleted or malformed row) becomes
/// a row with an empty payload rather than a crash — a page must never fail
/// whole for one bad document — and the callers read `QueryPage.wellFormed`,
/// which is where the skip is performed.
PageRow rowFromDocument(DocumentSnapshot doc) {
  final Object? data = doc.data();
  final List<String> ancestors = <String>[];
  DocumentReference? parent = doc.reference.parent.parent;
  while (parent != null) {
    ancestors.insert(0, parent.id);
    parent = parent.parent.parent;
  }
  return PageRow(
    id: doc.id,
    data: data is Map ? Map<String, dynamic>.from(data) : <String, dynamic>{},
    ancestors: ancestors,
  );
}

/// Narrows [query] to one place, as the city filters mean it.
///
/// A *region* matches the region itself and every city inside it: the list is
/// flat, so a contractor who picked الدرعية was invisible to a customer
/// filtering الرياض even though both meant the Riyadh region. A *city* matches
/// only itself — expanding that direction too would make a city filter
/// meaningless. See `AllCities.filterValuesFor`.
///
/// `whereIn` and `isEqualTo` are served by the same single-field index, so the
/// region case costs no new index and no extra read: Firestore merges the
/// disjunction server-side and still bills one document per result.
Query _whereLocation(Query query, String? location) {
  final List<String> values = AllCities.filterValuesFor(location);
  if (values.isEmpty) return query;
  if (values.length == 1) {
    return query.where('location', isEqualTo: values.first);
  }
  return query.where('location', whereIn: values);
}

class UsersFirestore implements ContractorsReads, IdeasReads, RequestsWrites, RequestsOwnerReads, RequestsReads, ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  UsersFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never as a field default.
  ///
  /// `FirebaseFirestore.instance` throws if Firebase has not been initialised,
  /// and a field default made that throw at *construction* — so building a
  /// cubit that holds one of these required a live Firebase before any method
  /// was called. Resolving on first use defers the throw to the call that
  /// actually needs a database, and lets tests inject a fake.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  /// Documents fetched per page.
  ///
  /// Was 3–4, which meant a single flick through the list fired several
  /// sequential round trips (and several billed reads) before the user had even
  /// stopped scrolling.
  static const int pageSize = 15;

  /// Phone number of the signed-in user, or `''` for a guest.
  ///
  /// Deliberately not `late`: guests never sign in, so a `late` field turned
  /// every guest-triggered write into a `LateInitializationError`.
  String phone = '';

  /// Last profile loaded through [gettUserDataByPhone]; `null` for guests.
  UserModel? userModel;

  final Map<String, _QueryCursor> _cursors = <String, _QueryCursor>{};

  // The `_userSubcollections` / `_askedServiceSubcollections` lists used to
  // sit here, feeding the client-side account purge. That walk is gone —
  // deletion goes through the `deleteAccount` callable, and the authoritative
  // list of what hangs off an account lives beside the walker that uses it:
  // `ACCOUNT_SUBCOLLECTIONS` in `backend/functions/index.js`.

  /// The signed-in user's phone, or a clear failure for guests.
  ///
  /// Every write that targets `users/{phone}` without being handed an explicit
  /// phone number goes through here.
  String get _currentPhone {
    if (phone.isEmpty) {
      throw StateError(
        'UsersFirestore.phone is not set: this action requires a signed-in user.',
      );
    }
    return phone;
  }

  _QueryCursor _cursorFor(String key) =>
      _cursors.putIfAbsent(key, () => _QueryCursor());

  /// Runs one page of [buildQuery], advancing the cursor stored under
  /// [cursorKey].
  ///
  /// Always returns a page; end-of-data is [QueryPage.end], and once a cursor is
  /// spent no further query is issued for it at all.
  ///
  /// No `count()` aggregation is involved: a page shorter than [pageSize] (or
  /// an empty one) already proves the end of the data, and the aggregations
  /// were both an extra billed operation and a correctness trap — `count == 0`
  /// doubled as the "not counted yet" sentinel, so a genuinely empty result
  /// re-ran the aggregation on every single call.
  Future<QueryPage> _paginate({
    required String cursorKey,
    required Query Function() buildQuery,
    bool reset = false,
  }) async {
    final _QueryCursor cursor = _cursorFor(cursorKey);
    if (reset) cursor.reset();
    if (cursor.exhausted) return QueryPage.end;

    Query query = buildQuery().limit(pageSize);
    final DocumentSnapshot? lastDoc = cursor.lastDoc;
    if (lastDoc != null) {
      query = query.startAfterDocument(lastDoc);
    }

    final List<DocumentSnapshot> docs = (await query.get()).docs;

    // Never `.last` on an unchecked list: an empty page is end-of-data, not
    // `Bad state: No element`.
    if (docs.isEmpty) {
      cursor.exhausted = true;
      return QueryPage.end;
    }

    cursor.lastDoc = docs.last;
    // A short page means the server had nothing more to give. Recorded on the
    // cursor *and* handed back, so the caller can mark the list complete now
    // rather than after one more round trip.
    cursor.exhausted = docs.length < pageSize;
    return QueryPage(docs.map(rowFromDocument).toList(growable: false),
        exhausted: cursor.exhausted);
  }

  /// Whether an account already exists for [phone].
  ///
  /// A document read, not a query, and both halves of that matter.
  ///
  /// The phone IS the document id — `users/+9665…`, the same string
  /// `request.auth.uid` carries — so asking the collection to find the one
  /// document whose `phone` field equals its own id was always a query for
  /// something we could address directly. One read instead of a query, and no
  /// index.
  ///
  /// It also has to be a `get`, because `firestore.rules` no longer allows a
  /// client to `list` this collection unless every document the query returns
  /// is a contractor. This is the one caller that listed it unfiltered, and a
  /// customer signing in would have been denied. The site has always done it
  /// this way (`SignupForm.tsx`); this brings the app into step.
  Future<bool> checkUserExistance(String phone) async {
    final DocumentSnapshot<Map<String, dynamic>> snapshot =
        await dB.collection('users').doc(phone).get();

    return snapshot.exists;
  }

  /// Writes the account document at signup.
  ///
  /// Merging, which it did not used to be. A non-merging `set` of
  /// `UserModel.toJson()` overwrites the whole document with whatever the
  /// client happens to hold — and the fields it does NOT hold are the
  /// server-owned ones: the verification status, and now the reputation
  /// aggregates and the frozen legacy arrays. Reused for anything other than
  /// creation it would erase them, and `firestore.rules.next` refuses exactly
  /// that write, so the failure would arrive as a profile save that stopped
  /// working rather than as data loss. Merging makes it safe either way.
  Future storeUserData(UserModel userModel) async {
    await dB.collection('users').doc(userModel.phone).set(
          userModel.toJson(),
          SetOptions(merge: true),
        );
  }

  Future<UserModel> gettUserDataByPhone(String phone) async {
    this.phone = phone;
    final DocumentSnapshot<Map<String, dynamic>> documentSnapshot =
        await dB.collection('users').doc(phone).get();

    final Map<String, dynamic>? data = documentSnapshot.data();
    if (data == null) {
      throw StateError('No user document found for $phone.');
    }

    final UserModel loaded = UserModel.fromJson(data);
    userModel = loaded;
    return loaded;
  }

  Future updateName(
      {required String name,
      required String phone,
      required bool wasCustomer}) async {
    await dB.collection('users').doc(phone).update({
      'name': name.trim(),
    });
  }

  /// Moves an account's city.
  ///
  /// One field, one write — `location` is what every city filter compares by
  /// equality, so the caller must pass an `AllCities.places` entry verbatim.
  Future updateLocation(
      {required String location, required String phone}) async {
    await dB.collection('users').doc(phone).update({
      'location': location.trim(),
    });
  }

  Future<void> updateImageUrl(
      {required String url,
      required String phone,
      required bool wasCustomer}) async {
    await dB.collection('users').doc(phone).update({
      'imageUrl': url,
    });
  }

  Future addNewService({required String service, required String phone}) async {
    await dB.collection('users').doc(phone).update({
      'services': FieldValue.arrayUnion([service]),
    });
  }

  @override
  Future<QueryPage> paginateAllWorkers(
      {bool? reset, String? service, String? location, bool? byRating}) async {
    final bool sortByRating = byRating == true;

    return _paginate(
      // Each filter combination owns its cursor.
      cursorKey: 'workers|${sortByRating ? 'rating' : 'date'}|$service|'
          '$location',
      reset: reset == true,
      buildQuery: () {
        if (sortByRating) {
          // Ordered on `ratingScore`, which only `onReviewWritten` writes.
          //
          // Two changes hide in those two lines. The first is the sort key: the
          // old one was `commulativeRating`, an average every client computed
          // and wrote for itself, so the directory ranked contractors on a
          // number they were free to author. The second is the filter — a
          // `wasCustomer` clause that this query used to have and lost, which
          // is why rated *customers* have been leaking into the top-rated
          // *contractor* feed. The dead composite index in
          // `firestore.indexes.json` is the fossil of it.
          //
          // No `isNull` clause is needed: `orderBy` already excludes documents
          // missing the field, and the trigger deletes `ratingScore` outright
          // when a contractor's review count reaches zero — so unrated accounts
          // drop out for free.
          //
          // This query returns NOTHING until the migration's aggregates phase
          // has run. See the hard gate in `REVIEWS_MIGRATION.md`.
          return dB
              .collection('users')
              .where('wasCustomer', isEqualTo: false)
              .orderBy('ratingScore', descending: true);
        }

        Query query =
            dB.collection('users').where('wasCustomer', isEqualTo: false);
        if (service != null) {
          query = query.where('services', arrayContains: service);
        }
        query = _whereLocation(query, location);
        return query.orderBy('date', descending: true);
      },
    );
  }

  /// One page of contractors, read for the **portfolio photos** on their
  /// documents rather than for the contractors themselves.
  ///
  /// This is what feeds معرض الأفكار. It is deliberately the same query as
  /// [paginateAllWorkers] with its own cursor, not a shared one: the gallery
  /// and the directory are walked at different speeds by different screens, and
  /// a shared cursor would have each of them skipping the other's pages.
  ///
  /// It reads whole user documents to get at an array field, which sounds
  /// wasteful and is not: Firestore bills per document, not per field, so there
  /// is no cheaper way to read `projects` — and one document here yields
  /// several photos, which makes this the *least* expensive feed in the app per
  /// item shown.
  ///
  /// A dedicated `ideaPhotos` collection would let the query order by photo,
  /// but it would have to be maintained by a trigger on every portfolio edit
  /// and would duplicate data the user document already owns. Not worth it
  /// until the gallery is the app's busiest screen.
  Future<QueryPage> paginateIdeaContractors({
    bool? reset,
    String? service,
    String? location,
  }) async {
    return _paginate(
      // Each filter combination owns its cursor, and none of them is shared
      // with the directory's.
      cursorKey: 'ideas|$service|$location',
      reset: reset == true,
      buildQuery: () {
        Query query =
            dB.collection('users').where('wasCustomer', isEqualTo: false);
        if (service != null) {
          query = query.where('services', arrayContains: service);
        }
        query = _whereLocation(query, location);
        // Same ordering, and therefore the same composite indexes, as
        // [paginateAllWorkers] — see `firestore.indexes.json`. Reusing them is
        // why this feed needed no new index, and a missing index has already
        // taken a whole tab of this app down for every user.
        return query.orderBy('date', descending: true);
      },
    );
  }

  /// The seam's gallery: a page of contractors, flattened into their
  /// photographs by [IdeaPhoto.fromContractor] — the projection the cubit made
  /// itself before the seam, moved here unchanged.
  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city}) async {
    final QueryPage page = await paginateIdeaContractors(reset: reset, service: trade, location: city);
    return IdeasPage(<IdeaPhoto>[
      for (final PageRow row in page.wellFormed) ...IdeaPhoto.fromContractor(UserModel.fromJson(row.data)),
    ], exhausted: page.exhausted);
  }

  Future<QueryPage> paginateAllGoods(
      {bool? wasLargeEquipment,
      String? location,
      String? postedAfter,
      bool? reset}) async {
    return _paginate(
      // The window is part of the cursor key: two windows are two queries, and
      // a cursor carried between them starts the new walk partway down a list
      // it never read.
      cursorKey: 'goods|$wasLargeEquipment|$location|$postedAfter',
      reset: reset == true,
      buildQuery: () {
        Query query = dB.collectionGroup('goods');
        if (wasLargeEquipment != null) {
          // `null` is "no filter"; a value filters on that value. This used to
          // filter on `true` for any non-null argument, so `false` — "small
          // equipment only", to any reader of the signature — quietly returned
          // the large listings instead. `UsersCubit.paginateAllGoods` folds
          // its toggle's `false` to `null` before it gets here, which is why
          // nothing showed; the method is public and the contract should hold
          // on its own.
          query = query.where('wasLargeEquipment', isEqualTo: wasLargeEquipment);
        }
        query = _whereLocation(query, location);
        // A range on `date`, already the ordered field, so it rides the
        // collection-group `date DESC` override rather than needing a new
        // index. See `data/posted_since.dart`.
        if (postedAfter != null && postedAfter.isNotEmpty) {
          query = query.where('date', isGreaterThanOrEqualTo: postedAfter);
        }
        return query.orderBy('date', descending: true);
      },
    );
  }

  /// Contractors who work in [trades], preferring those in [location].
  ///
  /// Used to tell the right contractors that a matching project has just been
  /// posted. Categories are worth little on their own: they let a contractor
  /// who happens to open the app filter the feed, but the marketplace only
  /// actually moves when the work comes to them.
  ///
  /// **Cost, stated plainly.** `arrayContains` may appear once per query, so
  /// this is one query per trade — at most five, since the picker caps a
  /// request at five trades — each capped at [perTrade] documents. Worst case
  /// is 5 x [perTrade] reads, paid once, when a customer publishes a project.
  /// That is the single most expensive thing this app does per user action, and
  /// it buys the thing the whole product exists for.
  ///
  /// Runs on the existing `services CONTAINS + location + wasCustomer + date`
  /// composite index — no new index, so nothing here can fail the silent way a
  /// missing index does.
  ///
  /// Availability is **not** filtered in the query. Firestore excludes
  /// documents that lack a field entirely, so `where('isAvailable', true)`
  /// would drop every contractor who signed up before that flag existed — which
  /// is all of them. The caller filters the returned models instead.
  ///
  /// Returns deduplicated phones. Never throws: a failure here must not cost
  /// the customer their published project.
  Future<List<UserModel>> findContractorsForTrades({
    required List<String> trades,
    String? location,
    int perTrade = 12,
    int maxTotal = 30,
  }) async {
    if (trades.isEmpty) return const <UserModel>[];

    final Map<String, UserModel> found = <String, UserModel>{};

    for (final String trade in trades.take(5)) {
      if (found.length >= maxTotal) break;
      final String needle = trade.trim();
      if (needle.isEmpty) continue;

      try {
        Query query = dB
            .collection('users')
            .where('wasCustomer', isEqualTo: false)
            .where('services', arrayContains: needle);
        query = _whereLocation(query, location);

        final QuerySnapshot snapshot =
            await query.orderBy('date', descending: true).limit(perTrade).get();

        for (final QueryDocumentSnapshot doc in snapshot.docs) {
          final Object? data = doc.data();
          if (data is! Map) continue;
          final UserModel worker = UserModel.fromJson(data);
          if (worker.phone.trim().isEmpty) continue;
          found.putIfAbsent(worker.phone, () => worker);
          if (found.length >= maxTotal) break;
        }
      } catch (_) {
        // One trade failing must not lose the others.
        continue;
      }
    }

    return found.values.toList();
  }

  /// The seam's profile read (54c): the address is the phone here; an absent
  /// document is null, not the StateError the direct read throws.
  @override
  Future<UserModel?> fetchProfile(String address) async {
    if (address.trim().isEmpty) return null;
    try {
      return await getEachWorkerData(address.trim());
    } on StateError {
      return null;
    }
  }

  /// The seam's reviews read (54c): one page of `ReviewsFirestore.pageSize`,
  /// no cursor — the Firestore feed has none; the page is the whole answer.
  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async {
    if (address.trim().isEmpty || startAfter != null) return ReviewsPage.end;
    final List<RateModel> reviews = await ReviewsFirestore().fetchReviews(subjectPhone: address.trim());
    return ReviewsPage(reviews: reviews, cursor: null, exhausted: true);
  }

  Future<UserModel> getEachWorkerData(String phone) async {
    final DocumentSnapshot<Map<String, dynamic>> snapshot =
        await dB.collection('users').doc(phone).get();

    final Map<String, dynamic>? data = snapshot.data();
    if (data == null) {
      throw StateError('No user document found for $phone.');
    }
    return UserModel.fromJson(data);
  }

  Future addNewGood2(
      {required GoodModel goodModel, required String phone}) async {
    await dB
        .collection('users')
        .doc(phone)
        .collection('goods')
        .doc(goodModel.date)
        .set(
          goodModel.toJson(),
        );
  }

  Future updateUserHourRate(
      {required String rate, required String phone}) async {
    await dB.collection('users').doc(phone).update({
      'hourlyRate': rate,
    });
  }

  Future updateAboutMe(String aboutMe) async {
    await dB.collection('users').doc(_currentPhone).update({
      'aboutMe': aboutMe,
    });
  }

  Future addCommentToWorker(CommentModel commentModel, workerPhone) async {
    await dB.collection('users').doc(workerPhone).update({
      'comments': FieldValue.arrayUnion([commentModel.toJson()]),
    });
  }

  /// Appends [rateModel] to the worker's assessments and recomputes the
  /// cumulative average.
  ///
  /// Runs in a transaction so the average is derived from the *server's*
  /// assessment list with the new rating included. The previous version
  /// averaged a stale in-memory list — which excluded the rating being
  /// submitted, and divided by zero (writing `NaN` into `commulativeRating`)
  /// whenever that list was empty. `NaN` then poisoned
  /// `orderBy('commulativeRating')` and crashed the rating widgets.
  /// Adds one rating to a contractor and recomputes their average.
  ///
  /// Keyed by phone rather than by [UserModel]: the only thing this ever needed
  /// from the model was `.phone`, and requiring the whole document meant any
  /// caller that had a phone number — such as the completion prompt on a
  /// finished payment plan — had to spend a read fetching a user just to rate
  /// them.
  /// Files a contractor's verification claim.
  ///
  /// Writes to `verificationRequests/{phone}` — keyed by phone, so re-sending
  /// replaces rather than queues a second review.
  ///
  /// The client can do exactly this and no more. It cannot set
  /// `verificationStatus` on the user document; `firestore.rules` refuses that
  /// from every client SDK, and only `onVerificationRequestCreated` (Admin SDK,
  /// rules bypassed) may decide. That asymmetry is the whole reason the badge
  /// is worth anything.
  Future<void> submitVerification(VerificationRequest request) async {
    if (request.contractorPhone.isEmpty) {
      throw ArgumentError('A verification request needs a phone.');
    }
    // Merged, and that is load-bearing for a RESUBMISSION after a rejection.
    //
    // The trigger mirrors its findings onto this same document
    // (`registryOutcome`, `documentMatches`, `registryName`,
    // `documentScanNote`), and a moderator's verdict adds `decidedBy`,
    // `decidedAt` and `note`. A non-merging `set` dropped every one of them,
    // and dropping a key counts as changing it — so
    // `diff(resource.data).affectedKeys().hasOnly([the seven submission
    // fields])` in `firestore.rules` refused the write. A contractor who was
    // turned down could never submit again: the form reported
    // permission-denied for ever, on the one path back.
    //
    // Merging changes only the seven the rule names. `status` returns to
    // `pending`, which is what puts the request back in the queue, and the
    // trigger overwrites its own evidence fields on the re-scan.
    await dB
        .collection('verificationRequests')
        .doc(request.contractorPhone)
        .set(request.toJson(), SetOptions(merge: true));
  }

  /// Marks one of a seller's listings sold, or puts it back on sale.
  ///
  /// One field, merged, keyed by the listing's own date id — so it cannot
  /// disturb the rest of the document and cannot touch anybody else's listing.
  Future<void> setGoodAvailability({
    required String ownerPhone,
    required String goodDate,
    required bool isAvailable,
  }) async {
    if (ownerPhone.isEmpty || goodDate.isEmpty) {
      throw ArgumentError('Updating a listing needs an owner and a date.');
    }
    await dB
        .collection('users')
        .doc(ownerPhone)
        .collection('goods')
        .doc(goodDate)
        .set(
      <String, dynamic>{'isAvailable': isAvailable},
      SetOptions(merge: true),
    );
  }

  /// One page of a seller's own listings, newest first.
  ///
  /// A plain subcollection query on `users/{phone}/goods`, **not** a collection
  /// group: a seller's listings all live under their own document, so this
  /// needs no new composite index and no recursive-wildcard rule. It runs on
  /// the `goods.date` COLLECTION ordering that `firestore.indexes.json` already
  /// declares.
  Future<QueryPage> paginateMyGoods({
    required String ownerPhone,
    bool reset = false,
  }) {
    if (ownerPhone.isEmpty) {
      throw ArgumentError('Listing a seller\'s goods requires a phone.');
    }
    return _paginate(
      cursorKey: 'myGoods|$ownerPhone',
      reset: reset,
      buildQuery: () => dB
          .collection('users')
          .doc(ownerPhone)
          .collection('goods')
          .orderBy('date', descending: true),
    );
  }

  /// Adds one finished project to a contractor's public completed-work count.
  ///
  /// Idempotent **by [jobId]**, checked inside a transaction. `arrayUnion`
  /// alone cannot provide that: it deduplicates byte-identical elements only,
  /// and the element embeds a fresh `completedAt` — so every replay (a retry,
  /// a second device, the completion button AND the final paid stage both
  /// firing for one project) was a *different* map and appended a second
  /// entry. That matters more here than almost anywhere else in the app: this
  /// figure is social proof shown to customers deciding who to hire, and
  /// `jobsDone.length` is rendered raw.
  ///
  /// Only the id, a title and a date go in. Nothing about what the customer
  /// paid: `jobsDone` is on a **publicly readable** user document, and the
  /// amounts on a project are between the two parties.
  Future<void> recordCompletedJob({
    required String contractorPhone,
    required String jobId,
    required String title,
  }) async {
    if (contractorPhone.isEmpty || jobId.isEmpty) {
      throw ArgumentError('Recording a completed job needs a phone and an id.');
    }

    final DocumentReference<Map<String, dynamic>> ref =
        dB.collection('users').doc(contractorPhone);
    await dB.runTransaction((Transaction tx) async {
      final DocumentSnapshot<Map<String, dynamic>> snap = await tx.get(ref);
      final Object? stored = snap.data()?['jobsDone'];
      final bool already = stored is List &&
          stored.any((dynamic job) => job is Map && job['id'] == jobId);
      if (already) return;
      tx.set(
        ref,
        <String, dynamic>{
          'jobsDone': FieldValue.arrayUnion(<dynamic>[
            <String, dynamic>{
              'id': jobId,
              'title': title,
              'completedAt': DateTime.now().toString(),
            }
          ]),
        },
        SetOptions(merge: true),
      );
    });
  }

  /// Flips a contractor's "taking on work" flag. One field, merged.
  Future<void> setAvailability({
    required String contractorPhone,
    required bool isAvailable,
  }) async {
    if (contractorPhone.isEmpty) {
      throw ArgumentError('Setting availability requires a phone.');
    }
    await dB.collection('users').doc(contractorPhone).set(
      <String, dynamic>{'isAvailable': isAvailable},
      SetOptions(merge: true),
    );
  }

  // `addRating` and `replyToRating` used to sit here: the legacy path that
  // wrote a review as an `assessments` array element on the subject's own
  // user document and recomputed `commulativeRating` on the client. Nothing
  // calls either any more — every rating in the app (profile composer AND the
  // payment plan's completion prompt) now files a document through
  // `ReviewsFirestore.createReview`, and `onReviewWritten` owns the
  // aggregates. Deleted rather than left as an open door back into a store
  // the directory no longer reads. See REVIEWS_MIGRATION.md.

  Future addProject(ProjectModel projectModel) async {
    await dB.collection('users').doc(_currentPhone).update({
      'projects': FieldValue.arrayUnion([projectModel.toJson()]),
    });
  }

  Future removeService(String userPhone, String service) async {
    await dB.collection('users').doc(userPhone).update({
      'services': FieldValue.arrayRemove([service]),
    });
  }

  // ---- The project seams (H4g-2): the same writes and reads, by the names
  // the cubit chooses between this and the API.

  /// The cubit tells the applicants of an edit itself on Firestore.
  @override
  bool get applicantsAreTold => false;

  /// Firestore keeps no invitation: the cubit writes the contractor's notice from the phone.
  @override
  bool get invitesThemselves => false;

  @override
  Future<bool> invite(AskedService request, UserModel contractor) =>
      throw UnsupportedError('Firestore keeps no invitation: the cubit writes the notice (invitesThemselves)');

  /// The document's address is the phone and the date; the API's is `''`.
  @override
  Future<String> publish(AskedService request) async {
    await addAskedService(request);
    return '';
  }

  @override
  Future<void> updateContent(AskedService request) => updateAskedService(request);

  /// The project's own lifecycle actions (H4h-3), by the methods they always
  /// were — the document's address is the phone and the date.
  @override
  Future<void> setOpen(AskedService request, {required bool isOpen}) =>
      setAskedServiceOpen(phone: request.customerPhone, date: request.date, isOpen: isOpen);

  @override
  Future<void> withdraw(AskedService request) async => removeAskedService(request);

  @override
  Future<void> complete(AskedService request, {required String completedAt, String? title}) => setAskedServiceStatus(
        phone: request.customerPhone,
        date: request.date,
        status: AskedServiceStatus.completed,
        completedAt: completedAt,
      );

  @override
  Future<QueryPage> fetchMine({
    required String phone,
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.all,
  }) =>
      paginateMyAskedServices(phone: phone, reset: reset, filter: filter);

  /// One read of the document — whole by construction; [id] is its `date`.
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) =>
      fetchAskedService(customerPhone: phone, serviceDate: id);

  /// Files a new project — **pending**, and off every board until an admin
  /// passes it.
  ///
  /// The status is forced here rather than trusted from the model, exactly as
  /// `PropertiesFirestore.add` forces it: the composer builds an
  /// [AskedService] from form fields and there is no reason for a form to be
  /// the thing that decides whether its own project is published.
  /// `firestore.rules` refuses anything else on create, so this is the client
  /// agreeing with the rule rather than the rule catching the client.
  ///
  /// `isOpen` goes with it, false, because that is the field the board's
  /// `where` actually reads — see [paginateAskedServices].
  Future addAskedService(AskedService askedService) async {
    final Map<String, dynamic> data = askedService.toJson();
    data['status'] = AskedServiceStatus.pending.name;
    data['isOpen'] = false;
    data['reviewNote'] = '';
    data['reviewedAt'] = '';
    await dB
        .collection('users')
        .doc(askedService.customerPhone)
        .collection('askedServices')
        .doc(askedService.date)
        .set(data);
  }

  /// Firestore keeps every project on its board, closed ones too (`RequestsReads`, divergence 1).
  @override
  bool get holdsClosed => true;

  /// Firestore's board answers «الكل» as a list of its own (`RequestsReads`, divergence 1).
  @override
  bool get holdsAll => true;

  /// The board through the public read seam (H5-0b): this store's page, un-narrowed by [trades] —
  /// the cubit narrows by label, as it always has (`RequestsReads`, divergence 2).
  @override
  Future<QueryPage> fetchBoard({
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.open,
    String? postedAfter,
    List<String> trades = const <String>[],
  }) =>
      paginateAskedServices(reset: reset, filter: filter, postedAfter: postedAfter);

  /// No public read by address here: a Firestore row arrives whole from the board, and a project's
  /// address is its customer's phone and its date (`fetchAskedService`), not an id.
  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => null;

  /// The document's own counter, by its customer's phone and its date.
  @override
  Future<bool> recordView(AskedService project) async {
    await incrementAskedServiceViews(customerPhone: project.customerPhone, serviceDate: project.date);
    return true;
  }

  /// One page of the newest asked services, optionally narrowed to open or
  /// closed requests.
  ///
  /// The first page used to be fetched twice — `await query.get().catchError(...)`
  /// followed by `(await query.get()).docs` — billing a duplicate read of this
  /// collection-group query on every launch. (The discarded call could not even
  /// swallow anything: its `catchError` callback returned `void` where a
  /// `QuerySnapshot` was required, so it would have thrown a type error.)
  ///
  /// [filter] is a **server-side** `where` for المفتوحة, and a post-filter for
  /// المغلقة.
  ///
  /// It used to be post-query for both, because `where('isOpen', isEqualTo:
  /// true)` does not match documents that LACK the field — Firestore does not
  /// index a missing field, so such a document is not `false`, it is invisible
  /// — and every request written before the lifecycle shipped lacked it. A
  /// server-side filter would have hidden the entire production backlog rather
  /// than showing it as open.
  ///
  /// That is fixed at the data, not worked around here:
  /// `backend/tools/backfill_asked_service_status.js` wrote `isOpen` and `status` onto
  /// every document missing either, deriving the value from whichever field was
  /// present so nothing changed on screen. Both front ends have written both on
  /// create since. **The `where` below is only correct because that backfill
  /// has run** — do not copy this pattern onto a field that has not had one.
  ///
  /// المغلقة stays a post-filter on purpose: it is the rarer view, and giving
  /// it its own `isOpen == false` slot would need a second cursor to avoid
  /// sharing one with the open query.
  ///
  /// Returns `null` only on a genuine end-of-data. An empty **non-null** list
  /// means "a page came back but nothing in it matched the filter" — the caller
  /// must keep paging rather than treating it as the end.
  ///
  /// [postedAfter] is a `YYYY-MM-DD` cutoff from `PostedSince.cutoff` — a range
  /// on `date`, the field this already orders by. See `data/posted_since.dart`.
  /// Combined with the open filter it is served by the composite
  /// `isOpen ASC, date DESC` collection-group index.
  Future<QueryPage> paginateAskedServices({
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.all,
    String? postedAfter,
  }) async {
    // المفتوحة is the board's default and the view worth an index. The cursor
    // key carries it because an open-only walk and an unfiltered walk are two
    // different queries — sharing one cursor would start the second partway
    // down a list it never read.
    final bool openOnly = filter == AskedServiceFilter.open;

    final QueryPage page = await _paginate(
      cursorKey: 'askedServices|${openOnly ? 'open' : 'any'}',
      reset: reset,
      buildQuery: () {
        Query query = dB.collectionGroup('askedServices');
        if (openOnly) query = query.where('isOpen', isEqualTo: true);
        if (postedAfter != null && postedAfter.isNotEmpty) {
          query = query.where('date', isGreaterThanOrEqualTo: postedAfter);
        }
        return query.orderBy('date', descending: true);
      },
    );

    // `open` is already correct at the server: a pending project is written
    // `isOpen: false`, so the `where` above never returns one. `all` and
    // `closed` fall through to the post-filter below, which is what keeps an
    // unreviewed project off the board — it used to surface under «مغلق»,
    // described as something it is not.
    if (openOnly) return page;

    return page.withRows(page.rows.where((PageRow row) {
      final bool isOpen = asBool(row.data['isOpen'], fallback: true);
      final AskedServiceStatus status =
          _statusOf(row.data['status'], isOpen: isOpen);
      return filter.matchesPublicly(isOpen, status);
    }).toList());
  }

  /// One page of projects in [status], newest first — the admin queue.
  ///
  /// A `status ASC, date DESC` collection-group index serves it, which is the
  /// same shape as the board's own `isOpen ASC, date DESC` and costs the same:
  /// one equality and the ordering. No post-filter, because a queue that has
  /// to read past what it is not showing is a queue that bills for other
  /// people's projects.
  ///
  /// The cursor key carries the status: a walk through المرفوضة and a walk
  /// through قيد المراجعة are two different queries, and sharing one cursor
  /// would start the second partway down a list it never read.
  Future<QueryPage> paginateProjectsForReview({
    required AskedServiceStatus status,
    bool reset = false,
  }) {
    return _paginate(
      cursorKey: 'projectReview|${status.name}',
      reset: reset,
      buildQuery: () => dB
          .collectionGroup('askedServices')
          .where('status', isEqualTo: status.name)
          .orderBy('date', descending: true),
    );
  }

  /// Records an admin's decision on a project — and only the decision.
  ///
  /// Four fields, written together and merged, exactly as
  /// `PropertiesFirestore.review` does: `status` is the verdict, `isOpen` is
  /// what the board's `where` reads and is derived from it so the two can never
  /// disagree, `reviewNote` is the reason the owner will read, and `reviewedAt`
  /// is when. Nothing else is touched — `firestore.rules` refuses a moderator
  /// write that also edits the project it is approving.
  Future<void> reviewAskedService({
    required String customerPhone,
    required String date,
    required AskedServiceStatus status,
    String reviewNote = '',
  }) async {
    await dB
        .collection('users')
        .doc(customerPhone)
        .collection('askedServices')
        .doc(date)
        .set(
      <String, dynamic>{
        'status': status.name,
        'isOpen': status.isPublished,
        'reviewNote': reviewNote,
        'reviewedAt': DateTime.now().toString(),
      },
      SetOptions(merge: true),
    );
  }

  /// A stored `status` as the enum, falling back the way the model does.
  ///
  /// Absent means the back catalogue, written before the review queue existed;
  /// those are already published and must keep reading as such — see
  /// `_statusFrom` in the model, whose fallback this mirrors.
  static AskedServiceStatus _statusOf(Object? raw, {required bool isOpen}) {
    final String name = raw is String ? raw.trim() : '';
    for (final AskedServiceStatus status in AskedServiceStatus.values) {
      if (status.name == name) return status;
    }
    return isOpen ? AskedServiceStatus.open : AskedServiceStatus.closed;
  }

  /// One page of **this user's own** requests, newest first.
  ///
  /// Reads `users/{phone}/askedServices` directly rather than paging the
  /// `collectionGroup` and filtering by `customerPhone` on the client, which is
  /// what "طلباتي" used to do. That was wrong in two ways at once: it billed a
  /// page of every customer's requests to surface at most a handful of the
  /// caller's own, and — because the screen stops paging as soon as a page
  /// yields nothing to show — a customer whose newest request had fallen out of
  /// the newest [pageSize] platform-wide was told they had no requests at all.
  ///
  /// The `date` descending index this needs at collection scope is already
  /// declared in `firestore.indexes.json` (`askedServices.date`, DESCENDING,
  /// COLLECTION).
  ///
  /// [filter] is applied client-side for the same reason as in
  /// [paginateAskedServices]: documents written before the `isOpen` field
  /// existed do not match a server-side equality on it. The waste is bounded
  /// here — these are only ever the caller's own documents.
  ///
  /// Returns `null` only on a genuine end-of-data; an empty non-null list means
  /// the page held nothing matching the filter, so keep paging.
  Future<QueryPage> paginateMyAskedServices({
    required String phone,
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.all,
  }) async {
    if (phone.isEmpty) return QueryPage.end;

    // Keyed by phone so switching account cannot resume from the previous
    // user's cursor. All three filters share one cursor, as above.
    final QueryPage page = await _paginate(
      cursorKey: 'myAskedServices|$phone',
      reset: reset,
      buildQuery: () => dB
          .collection('users')
          .doc(phone)
          .collection('askedServices')
          .orderBy('date', descending: true),
    );

    if (filter == AskedServiceFilter.all) return page;

    return page.withRows(page.rows.where((PageRow row) {
      final bool isOpen = asBool(row.data['isOpen'], fallback: true);
      return filter.matches(isOpen);
    }).toList());
  }

  /// Moves one asked service to [status].
  ///
  /// `status` and `isOpen` are written together, always: `status` is what this
  /// build renders, `isOpen` is what every older build and both feed filters
  /// read, and two writes that could land separately would let the same
  /// document say "قيد التنفيذ" on one phone and "مفتوح" on another.
  ///
  /// Written with `merge: true` so a legacy document that has never carried
  /// either field gains them without any of its other fields being wiped — a
  /// plain `set` would replace the whole document, and `update` would throw on
  /// a document that somehow no longer exists.
  ///
  /// Failures propagate: the caller must not report success before the write
  /// lands.
  Future<void> setAskedServiceStatus({
    required String phone,
    required String date,
    required AskedServiceStatus status,
    String completedAt = '',
  }) async {
    await dB.collection('users').doc(phone).collection('askedServices').doc(date).set(
      <String, dynamic>{
        'status': status.name,
        'isOpen': status == AskedServiceStatus.open,
        // Only ever added, never blanked: reopening a project must not erase
        // the record of when it was once finished.
        if (completedAt.isNotEmpty) 'completedAt': completedAt,
      },
      SetOptions(merge: true),
    );
  }

  /// The legacy مفتوح/مغلق toggle, expressed in lifecycle terms.
  Future<void> setAskedServiceOpen({
    required String phone,
    required String date,
    required bool isOpen,
  }) {
    return setAskedServiceStatus(
      phone: phone,
      date: date,
      status: isOpen ? AskedServiceStatus.open : AskedServiceStatus.closed,
    );
  }

  /// Counts one more view on a request.
  ///
  /// `increment` rather than read-then-write, so two people opening the same
  /// request at once cannot overwrite each other's count, and the caller never
  /// pays a read to add one. Callers must deduplicate per user before calling —
  /// this is one billed write every time it runs.
  Future<void> incrementAskedServiceViews({
    required String customerPhone,
    required String serviceDate,
  }) async {
    await dB
        .collection('users')
        .doc(customerPhone)
        .collection('askedServices')
        .doc(serviceDate)
        .set(
      <String, dynamic>{'views': FieldValue.increment(1)},
      SetOptions(merge: true),
    );
  }

  CollectionReference<Map<String, dynamic>> _applications(
          String customerPhone, String serviceDate) =>
      dB
          .collection('users')
          .doc(customerPhone)
          .collection('askedServices')
          .doc(serviceDate)
          .collection('applications');

  /// Files (or re-files) a contractor's application for a request.
  ///
  /// The document id is the contractor's phone, so a second application from
  /// the same contractor edits the first rather than adding a duplicate — and
  /// the denormalised `applicationsCount` is only incremented the first time.
  /// Both writes go in one batch so the counter can never drift away from the
  /// subcollection.
  ///
  /// Returns `true` when this was a new application.
  Future<bool> applyToAskedService({
    required String customerPhone,
    required String serviceDate,
    required ServiceApplication application,
  }) async {
    final DocumentReference<Map<String, dynamic>> applicationRef =
        _applications(customerPhone, serviceDate)
            .doc(application.contractorPhone);

    final DocumentSnapshot<Map<String, dynamic>> existing =
        await applicationRef.get();
    final bool isNew = !existing.exists;

    final Map<String, dynamic> payload = isNew
        ? application.toJson()
        : scrubRefilePayload(application.toJson(), existing.data());

    final WriteBatch batch = dB.batch();
    batch.set(applicationRef, payload, SetOptions(merge: true));
    if (isNew) {
      batch.set(
        dB
            .collection('users')
            .doc(customerPhone)
            .collection('askedServices')
            .doc(serviceDate),
        <String, dynamic>{'applicationsCount': FieldValue.increment(1)},
        SetOptions(merge: true),
      );
    }
    await batch.commit();

    return isNew;
  }

  /// Appends one round to a negotiation, and moves the numbers with it.
  ///
  /// `arrayUnion` rather than a read-modify-write: it appends without a billed
  /// read, and it cannot lose a round the other side filed in the same second —
  /// which a read-modify-write silently would, on the one screen where losing a
  /// message is the whole failure.
  ///
  /// **A round never touches `status`.** That is the design's entire safety
  /// argument: the never-self-approve clause in `firestore.rules` stays exactly
  /// as written, `onApplicationApproved` sees nothing, and an accepted counter
  /// is still the customer's existing approval batch.
  ///
  /// `price` and `durationDays` move only when the CONTRACTOR files the round —
  /// the stored offer is theirs, and a customer's counter is a proposal against
  /// it, not an edit of it.
  Future<void> appendQuoteRound({
    required String customerPhone,
    required String serviceDate,
    required String contractorPhone,
    required QuoteRound round,
    required NegotiationStatus negotiation,
  }) async {
    final Map<String, dynamic> patch = <String, dynamic>{
      'rounds': FieldValue.arrayUnion(<Map<String, dynamic>>[round.toJson()]),
      'negotiation': negotiation.name,
    };
    if (round.by == RoundBy.contractor) {
      if (round.hasPrice) patch['price'] = round.price;
      if (round.durationDays > 0) patch['durationDays'] = round.durationDays;
    }
    await _applications(customerPhone, serviceDate)
        .doc(contractorPhone)
        .set(patch, SetOptions(merge: true));
  }

  /// Every application on one request, newest first.
  ///
  /// Not paginated: a single request collects a handful of applications, and
  /// the owner needs to compare them all at once.
  Future<List<ServiceApplication>> fetchAskedServiceApplications({
    required String customerPhone,
    required String serviceDate,
  }) async {
    final QuerySnapshot<Map<String, dynamic>> snapshot =
        await _applications(customerPhone, serviceDate)
            .orderBy('date', descending: true)
            .limit(50)
            .get();

    return snapshot.docs
        .map((doc) => ServiceApplication.fromJson(doc.data()))
        .toList();
  }

  // ---- ContractorQuotes (H5-1b-3): the contractor's own quote, through the seam. What a filing
  // sets off stays the phone's here: the customer's notice, the response time, the negotiation.

  /// The phone writes «عرض جديد» itself on Firestore (`UsersCubit._notify`).
  @override
  bool get tellsTheCustomer => false;

  /// The phone folds a first quote's answer time into the contractor's document.
  @override
  bool get timesTheResponse => false;

  /// Rounds and site visits are this store's, and wired.
  @override
  bool get negotiates => true;

  /// By the project's customer and date, and the contractor's phone — the document's own address.
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) =>
      fetchMyApplication(customerPhone: project.customerPhone, serviceDate: project.date, contractorPhone: contractorPhone);

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) =>
      applyToAskedService(customerPhone: project.customerPhone, serviceDate: project.date, application: application);

  /// Every offer, with its path — the cubit narrows by [filter], as it always has.
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) =>
      paginateMyOffers(contractorPhone: contractorPhone, reset: reset);

  // ---- QuoteNegotiation (H5-1d): rounds and visits, through the seam. The phone writes the other
  // party's notice itself here.

  @override
  bool get tellsTheOtherParty => false;

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next) =>
      appendQuoteRound(
        customerPhone: project.customerPhone,
        serviceDate: project.date,
        contractorPhone: quote.contractorPhone,
        round: round,
        negotiation: next,
      );

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) =>
      setSiteVisit(
        customerPhone: project.customerPhone,
        serviceDate: project.date,
        contractorPhone: quote.contractorPhone,
        visitAt: visitAt,
        status: status,
        proposedBy: proposedBy,
      );

  // ---- CustomerQuotes (H5-1b-3): the customer's side, through the seam. The phone writes the
  // winner's and the losers' notices itself here.

  @override
  bool get tellsTheApplicants => false;

  @override
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project) =>
      fetchAskedServiceApplications(customerPhone: project.customerPhone, serviceDate: project.date);

  /// The one batch: the winner approved, every loser rejected, the project in progress.
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) =>
      approveApplication(
        customerPhone: project.customerPhone,
        serviceDate: project.date,
        contractorPhone: quote.contractorPhone,
        rejectedContractorPhones: <String>[for (final ServiceApplication other in losers) other.contractorPhone],
      );

  /// A status change, never a delete (see `UsersCubit.withdrawOfferFromCubit`).
  @override
  Future<void> withdrawOffer(MyOffer offer) => setApplicationStatus(
        customerPhone: offer.customerPhone,
        serviceDate: offer.serviceDate,
        contractorPhone: offer.application.contractorPhone,
        status: ServiceApplicationStatus.withdrawn,
      );

  /// The signed-in contractor's own application, or `null` if they have not
  /// applied. One document read, not a whole listing.
  Future<ServiceApplication?> fetchMyApplication({
    required String customerPhone,
    required String serviceDate,
    required String contractorPhone,
  }) async {
    final DocumentSnapshot<Map<String, dynamic>> snapshot =
        await _applications(customerPhone, serviceDate)
            .doc(contractorPhone)
            .get();

    final Map<String, dynamic>? data = snapshot.data();
    if (data == null) return null;
    return ServiceApplication.fromJson(data);
  }

  /// One page of every offer the contractor at [contractorPhone] has filed,
  /// newest first, across every project on the platform.
  ///
  /// A `collectionGroup` query, which is the only way to ask this question: the
  /// offers are scattered one-per-project under whichever customer posted them,
  /// so there is no single collection to read.
  ///
  /// Two things this needs that a nested query would not, both of which fail
  /// **silently and totally** if they are missing — the exact shape of failure
  /// that has already emptied a whole tab of this app once:
  ///
  ///  * a composite index on `applications` (contractorPhone ASC, date DESC) at
  ///    COLLECTION_GROUP scope, declared in `firestore.indexes.json`;
  ///  * a `match /{path=**}/applications/{id}` read rule, because a collection
  ///    group query is authorised only by a rule whose path starts with a
  ///    recursive wildcard — the nested `users/{phone}/askedServices/...` block
  ///    does not apply to it.
  ///
  /// Returns the raw page: the caller pairs each document with its parent path
  /// to build a [MyOffer].
  Future<QueryPage> paginateMyOffers({
    required String contractorPhone,
    bool reset = false,
  }) {
    if (contractorPhone.isEmpty) {
      throw ArgumentError('Listing offers requires a contractor phone.');
    }
    return _paginate(
      // Keyed by phone: signing in as somebody else must not inherit the
      // previous contractor's cursor and page into their offers.
      cursorKey: 'myOffers|$contractorPhone',
      reset: reset,
      buildQuery: () => dB
          .collectionGroup('applications')
          .where('contractorPhone', isEqualTo: contractorPhone)
          .orderBy('date', descending: true),
    );
  }

  /// One project, by the path an offer was found at. One document read.
  ///
  /// Used when a contractor taps an offer in "عروضي": the list itself is drawn
  /// entirely from the offer documents, so this is the only read the whole
  /// screen makes, and it is made once, on a deliberate tap.
  ///
  /// Returns `null` when the project has since been deleted, which is a normal
  /// outcome rather than an error — a customer may withdraw a request that
  /// still has offers filed against it.
  Future<AskedService?> fetchAskedService({
    required String customerPhone,
    required String serviceDate,
  }) async {
    if (customerPhone.isEmpty || serviceDate.isEmpty) return null;

    final DocumentSnapshot<Map<String, dynamic>> snapshot = await dB
        .collection('users')
        .doc(customerPhone)
        .collection('askedServices')
        .doc(serviceDate)
        .get();

    final Map<String, dynamic>? data = snapshot.data();
    if (data == null) return null;
    return AskedService.fromJson(data);
  }

  /// Accepts or rejects one application.
  Future<void> setApplicationStatus({
    required String customerPhone,
    required String serviceDate,
    required String contractorPhone,
    required ServiceApplicationStatus status,
  }) async {
    await _applications(customerPhone, serviceDate).doc(contractorPhone).set(
      <String, dynamic>{'status': status.name},
      SetOptions(merge: true),
    );
  }

  /// The hire, as one atomic write: the chosen offer goes `approved`, every
  /// other live offer goes `rejected`, and the request itself moves to
  /// [AskedServiceStatus.inProgress] and stops taking new offers.
  ///
  /// One `WriteBatch`, deliberately. These are not three decisions, they are
  /// three spellings of the same decision — and when they were three separate
  /// writes the app shipped every combination of them landing without the
  /// others: a hired contractor on a request still advertised as open, rivals
  /// waiting forever on offers that had already lost, and (on a crash between
  /// writes) an approval nobody else could see. A batch is all-or-nothing, so
  /// none of those states can exist again.
  Future<void> approveApplication({
    required String customerPhone,
    required String serviceDate,
    required String contractorPhone,
    required List<String> rejectedContractorPhones,
  }) async {
    final CollectionReference<Map<String, dynamic>> applications =
        _applications(customerPhone, serviceDate);

    final WriteBatch batch = dB.batch();
    batch.set(
      applications.doc(contractorPhone),
      <String, dynamic>{'status': ServiceApplicationStatus.approved.name},
      SetOptions(merge: true),
    );
    for (final String rival in rejectedContractorPhones) {
      if (rival == contractorPhone || rival.isEmpty) continue;
      batch.set(
        applications.doc(rival),
        <String, dynamic>{'status': ServiceApplicationStatus.rejected.name},
        SetOptions(merge: true),
      );
    }
    batch.set(
      dB
          .collection('users')
          .doc(customerPhone)
          .collection('askedServices')
          .doc(serviceDate),
      <String, dynamic>{
        'status': AskedServiceStatus.inProgress.name,
        'isOpen': false,
      },
      SetOptions(merge: true),
    );
    await batch.commit();
  }

  CollectionReference<Map<String, dynamic>> _hires(String customerPhone) =>
      dB.collection('users').doc(customerPhone).collection('hires');

  // `recordHire` is deliberately absent. `hires` is `allow write: if false` to
  // every client (see the hires section of `firestore.rules`), so the write
  // this used to make could only ever be refused. `onApplicationApproved` owns
  // it; `backend/tools/migrate_reviews.js` phase 1 repairs history.

  /// The hire this customer has of [contractorPhone], or `null`.
  ///
  /// One document read by known path, which is the whole point of the index.
  Future<HireRecord?> fetchHire({
    required String customerPhone,
    required String contractorPhone,
  }) async {
    if (customerPhone.isEmpty || contractorPhone.isEmpty) return null;
    final DocumentSnapshot<Map<String, dynamic>> snapshot =
        await _hires(customerPhone).doc(contractorPhone).get();
    final Map<String, dynamic>? data = snapshot.data();
    if (data == null) return null;
    return HireRecord.fromJson(data);
  }

  /// Folds one time-to-quote into the contractor's running average.
  ///
  /// Two `FieldValue.increment`s on their own user document, so concurrent
  /// offers cannot lose each other's contribution the way a read-modify-write
  /// would. Merged, because both fields are absent on every account that
  /// predates them.
  Future<void> recordQuoteResponseTime({
    required String contractorPhone,
    required int minutes,
  }) async {
    if (contractorPhone.isEmpty || minutes < 0) return;
    await dB.collection('users').doc(contractorPhone).set(
      <String, dynamic>{
        'quoteResponses': FieldValue.increment(1),
        'quoteResponseMinutes': FieldValue.increment(minutes),
      },
      SetOptions(merge: true),
    );
  }

  /// Proposes, confirms or declines the site visit on one offer.
  ///
  /// Three fields, merged onto the offer document — the visit lives there
  /// rather than in a collection of its own. See the site-visit block in
  /// [ServiceApplication].
  Future<void> setSiteVisit({
    required String customerPhone,
    required String serviceDate,
    required String contractorPhone,
    required String visitAt,
    required SiteVisitStatus status,
    required String proposedBy,
  }) async {
    await _applications(customerPhone, serviceDate).doc(contractorPhone).set(
      <String, dynamic>{
        'visitAt': visitAt,
        'visitStatus': status.name,
        'visitProposedBy': proposedBy,
      },
      SetOptions(merge: true),
    );
  }

  /// Rewrites the two parts of a request its owner is allowed to change after
  /// publishing: the description and the site photos.
  ///
  /// [images] is nullable rather than defaulting to `[]` so that "the caller
  /// did not touch the photos" and "the caller removed every photo" stay
  /// distinguishable — the first must leave the stored array alone, the second
  /// must clear it. A merged `update` cannot express that difference on its
  /// own, because both look like an absent key.
  Future editAskedServiceDetails(
    String currentUserPhone,
    String askedServiceDate,
    String newDeatils, {
    List<String>? images,
  }) async {
    await dB
        .collection('users')
        .doc(currentUserPhone)
        .collection('askedServices')
        .doc(askedServiceDate)
        .update(<String, dynamic>{
      'serviceDetails': newDeatils,
      if (images != null) 'images': images,
    });
  }

  /// Rewrites a request in full — the brief included.
  ///
  /// `editAskedServiceDetails` above could only move `serviceDetails` and
  /// `images`, so a customer who picked the wrong city, mis-typed a budget or
  /// wanted to answer the catalogue's questions after publishing had exactly
  /// one route: delete the request and lose every offer on it. This is the
  /// route that does not cost them the offers.
  ///
  /// A **merge**, not a replace. The three counters — `applicationsCount`,
  /// `views`, and the lifecycle's `status`/`completedAt` — are carried on the
  /// model the caller built from the loaded copy, and a full overwrite from a
  /// stale copy would rewind them. Merging also leaves any field a newer build
  /// wrote and this one does not know about exactly where it is.
  /// The owner's edit.
  ///
  /// A project the queue has not passed goes back into it — the admin approved
  /// (or is about to approve) a particular description, and an edit is a
  /// different one. A project already **on** the board stays on it: by then it
  /// has offers against it and a contractor mid-negotiation, and taking it down
  /// to re-read a changed sentence costs more than it protects. That asymmetry
  /// is the whole policy, and `firestore.rules` enforces the same split.
  Future<void> updateAskedService(AskedService askedService) async {
    final Map<String, dynamic> data = askedService.toJson();
    if (askedService.status.awaitingReview) {
      data['status'] = AskedServiceStatus.pending.name;
      data['isOpen'] = false;
      // The reason described the version being replaced.
      data['reviewNote'] = '';
    }
    await dB
        .collection('users')
        .doc(askedService.customerPhone)
        .collection('askedServices')
        .doc(askedService.date)
        .set(data, SetOptions(merge: true));
  }

  Future removeGood(GoodModel goodModel) async {
    await dB
        .collection('users')
        .doc(goodModel.phone)
        .collection('goods')
        .doc(goodModel.date)
        .delete();
  }

  Future removeAskedService(AskedService askedService) async {
    await dB
        .collection('users')
        .doc(askedService.customerPhone)
        .collection('askedServices')
        .doc(askedService.date)
        .delete();
  }

  // `deleteUser` and its collection walkers used to sit here: the client-side
  // account purge. It stops working the moment `firestore.rules.next` lands —
  // reviews refuse every client delete, the account's owner included — and it
  // never reached `hires`, the reviews this user wrote on other people's
  // profiles, or the Auth record. Account deletion now goes through the
  // `deleteAccount` callable (`FunctionsApi.deleteAccount`), whose Admin-SDK
  // walk is resumable and finishes with the Auth record so a surviving session
  // cannot re-create the account.
}

/// What a re-filed offer may overwrite, and what it must leave alone.
///
/// A re-file is the contractor editing their words and their numbers. It is
/// NOT them rescheduling the site visit, NOT them undoing a decision the
/// customer already made, and NOT them erasing the negotiation — yet a fresh
/// model serialises every one of those at its default, and a merging `set`
/// writes the defaults straight over the stored document.
///
/// That is not hypothetical. It blanked a confirmed visit, and it silently
/// reset an *approved* offer to pending — which `onApplicationApproved` read as
/// a withdrawal and answered by deleting the customer's hire record, and with
/// it their right to review. `rounds` and `negotiation` have exactly the same
/// shape of danger: the model that a contractor's edit builds carries no
/// rounds, so merging it would erase every counter-offer either side had made.
///
/// Pulled out of `applyToAskedService` and made pure so it can be tested
/// without a Firestore. It is the most dangerous twenty lines in this file and
/// it had no test of its own.
///
/// [stored] is the existing document, or null when there is none.
Map<String, dynamic> scrubRefilePayload(
  Map<String, dynamic> payload,
  Map<String, dynamic>? stored,
) {
  if (stored == null) return payload;

  final Map<String, dynamic> out = <String, dynamic>{...payload};
  // The arranged visit always survives an edit.
  out.remove('visitAt');
  out.remove('visitStatus');
  out.remove('visitProposedBy');
  // So does the negotiation. A counter-offer is a record both sides point at.
  out.remove('rounds');
  out.remove('negotiation');
  // An approval always survives an edit. A withdrawn offer being re-filed
  // genuinely is a fresh pending offer, so that one does reset.
  if (stored['status'] == ServiceApplicationStatus.approved.name) {
    out.remove('status');
  }
  return out;
}
