import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/json_parsing.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/data/models/service_application_model.dart';

import '../../models/comment_model.dart';
import '../../models/company_model.dart';
import '../../models/good_model.dart';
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

/// One page of documents, together with whether anything is left behind it.
///
/// The pagination methods used to return `List<DocumentSnapshot>?`, where
/// `null` meant end-of-data and an empty-but-non-null list meant "a page did
/// arrive, but a client-side filter rejected every row, so keep paging". Two
/// states that read almost identically at the call site, and every caller had
/// to remember the difference or silently stop a list early.
///
/// Reporting [exhausted] alongside the documents also fixes an off-by-one the
/// old shape could not express: when the final page comes back short, the
/// cursor knows it is spent, but the caller only found out on the *next* call.
/// Until then every list advertised one more page than existed.
class QueryPage {
  const QueryPage(this.docs, {required this.exhausted});

  /// Nothing left to read — and no query was issued to find that out.
  static const QueryPage end =
      QueryPage(<DocumentSnapshot>[], exhausted: true);

  final List<DocumentSnapshot> docs;

  /// No further page exists behind this one.
  final bool exhausted;

  bool get isEmpty => docs.isEmpty;
  bool get isNotEmpty => docs.isNotEmpty;
  int get length => docs.length;

  /// The same page with [docs] narrowed, for the wrappers that post-filter.
  ///
  /// Keeps the cursor's verdict intact: filtering every row out of a page says
  /// nothing about whether more pages exist.
  QueryPage withDocs(List<DocumentSnapshot> filtered) =>
      QueryPage(filtered, exhausted: exhausted);
}

class UsersFirestore {
  FirebaseFirestore dB = FirebaseFirestore.instance;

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

  /// Subcollections hanging off a `users/{phone}` document.
  ///
  /// Firestore does not cascade deletes, so account removal has to walk these
  /// explicitly or the documents stay live in the collection-group queries.
  static const List<String> _userSubcollections = <String>[
    'goods',
    'askedServices',
    // Firestore keeps a subcollection alive after its parent document is
    // deleted, so anything omitted here outlives the account forever.
    //
    // `fcmTokens` matters most: a token left on file is a device that keeps
    // being pushed to for an account that no longer exists. `notifications`
    // was already being orphaned before push existed — an inbox nobody can
    // open, still readable by anyone who knows the phone number.
    'notifications',
    'fcmTokens',
    // Guideline 1.2's block list. Local-first, but the mirrored copy is still
    // this user's data and has to go with the account.
    'blocked',
  ];

  /// Subcollections hanging off each `askedServices/{date}` document.
  ///
  /// A second level Firestore will not cascade either. Deleting the request
  /// document left every contractor's application underneath it live, keyed by
  /// the contractor's phone — other people's personal data, surviving inside a
  /// deleted account's subtree with no document above it to find them by.
  static const List<String> _askedServiceSubcollections = <String>[
    'applications',
    'plan',
  ];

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
    return QueryPage(docs, exhausted: cursor.exhausted);
  }

  Future<bool> checkUserExistance(String phone) async {
    QuerySnapshot querySnapshot = await FirebaseFirestore.instance
        .collection('users')
        .where('phone', isEqualTo: phone)
        .limit(1)
        .get();

    return querySnapshot.docs.isNotEmpty;
  }

  Future storeUserData(UserModel userModel) async {
    await FirebaseFirestore.instance
        .collection('users')
        .doc(userModel.phone)
        .set(
          userModel.toJson(),
        );
  }

  Future<UserModel> gettUserDataByPhone(String phone) async {
    this.phone = phone;
    final DocumentSnapshot<Map<String, dynamic>> documentSnapshot =
        await FirebaseFirestore.instance.collection('users').doc(phone).get();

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
          return dB
              .collection('users')
              .where('commulativeRating', isNull: false)
              .orderBy('commulativeRating', descending: true);
        }

        Query query =
            dB.collection('users').where('wasCustomer', isEqualTo: false);
        if (service != null) {
          query = query.where('services', arrayContains: service);
        }
        if (location != null) {
          query = query.where('location', isEqualTo: location);
        }
        return query.orderBy('date', descending: true);
      },
    );
  }

  Future<QueryPage> paginateAllGoods(
      {bool? wasLargeEquipment, String? location, bool? reset}) async {
    return _paginate(
      cursorKey: 'goods|$wasLargeEquipment|$location',
      reset: reset == true,
      buildQuery: () {
        Query query = dB.collectionGroup('goods');
        if (wasLargeEquipment != null) {
          // Preserves the original behaviour: a non-null value always filtered
          // on `true`, and callers pass `null` for "no filter".
          query = query.where('wasLargeEquipment', isEqualTo: true);
        }
        if (location != null) {
          query = query.where('location', isEqualTo: location);
        }
        return query.orderBy('date', descending: true);
      },
    );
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
  Future addRating(
      {required UserModel workerToBeRated,
      required RateModel rateModel}) async {
    final DocumentReference<Map<String, dynamic>> workerRef =
        dB.collection('users').doc(workerToBeRated.phone);
    final Map<String, dynamic> newRating =
        Map<String, dynamic>.from(rateModel.toJson());

    await dB.runTransaction((Transaction transaction) async {
      final DocumentSnapshot<Map<String, dynamic>> snapshot =
          await transaction.get(workerRef);
      if (!snapshot.exists) {
        throw StateError(
          'Cannot rate ${workerToBeRated.phone}: user document no longer exists.',
        );
      }

      final List<dynamic> assessments = asList(snapshot.data()?['assessments']);

      // The caller pushes this rating into its local copy optimistically, and a
      // contended transaction is replayed; identify the rating by rater +
      // timestamp so it is never counted twice.
      final bool alreadyStored = assessments.any((dynamic stored) =>
          stored is Map &&
          stored['rateAdderPhone'] == rateModel.rateAdderPhone &&
          stored['date'] == rateModel.date);
      if (!alreadyStored) {
        assessments.add(newRating);
      }

      double sumOfAllRatings = 0;
      int ratingsCount = 0;
      for (final dynamic stored in assessments) {
        if (stored is Map && stored['rate'] != null) {
          sumOfAllRatings += asDouble(stored['rate']);
          ratingsCount++;
        }
      }

      // Guard the division: an empty list must not produce NaN.
      final double newRate =
          ratingsCount == 0 ? 0 : sumOfAllRatings / ratingsCount;

      transaction.update(workerRef, {
        'assessments': assessments,
        'commulativeRating': newRate,
      });
    });
  }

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

  Future addAskedService(AskedService askedService) async {
    await dB
        .collection('users')
        .doc(askedService.customerPhone)
        .collection('askedServices')
        .doc(askedService.date)
        .set(askedService.toJson());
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
  /// [filter] is applied **client-side, after the fetch**, deliberately.
  /// `where('isOpen', isEqualTo: true)` does not match documents that lack the
  /// field, and every `askedServices` document written before this feature
  /// shipped lacks it — a server-side filter would therefore hide the entire
  /// production backlog rather than showing it as open. The cost is a few
  /// discarded reads per page while browsing المفتوحة.
  ///
  /// Backfill path, if the wasted reads ever matter: run a one-off script that
  /// walks `collectionGroup('askedServices')` and `set({'isOpen': true},
  /// SetOptions(merge: true))` on every document missing the field, then move
  /// the filter into [buildQuery] as `.where('isOpen', isEqualTo: ...)` (which
  /// also needs a composite `isOpen` + `date` index) and drop the post-filter
  /// below. Do not do that before the backfill has finished.
  ///
  /// Returns `null` only on a genuine end-of-data. An empty **non-null** list
  /// means "a page came back but nothing in it matched the filter" — the caller
  /// must keep paging rather than treating it as the end.
  Future<QueryPage> paginateAskedServices({
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.all,
  }) async {
    // The underlying query is identical for every filter, so all filters share
    // one cursor: switching filters resets it rather than forking it.
    final QueryPage page = await _paginate(
      cursorKey: 'askedServices',
      reset: reset,
      buildQuery: () =>
          dB.collectionGroup('askedServices').orderBy('date', descending: true),
    );

    if (filter == AskedServiceFilter.all) return page;

    return page.withDocs(page.docs.where((DocumentSnapshot doc) {
      final Object? data = doc.data();
      final bool isOpen =
          data is Map ? asBool(data['isOpen'], fallback: true) : true;
      return filter.matches(isOpen);
    }).toList());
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

    return page.withDocs(page.docs.where((DocumentSnapshot doc) {
      final Object? data = doc.data();
      final bool isOpen =
          data is Map ? asBool(data['isOpen'], fallback: true) : true;
      return filter.matches(isOpen);
    }).toList());
  }

  /// Opens or closes one asked service.
  ///
  /// Written with `merge: true` so a legacy document that has never carried the
  /// field gains it without any of its other fields being wiped — a plain
  /// `set` would replace the whole document, and `update` would throw on a
  /// document that somehow no longer exists.
  ///
  /// Failures propagate: the caller must not report success before the write
  /// lands.
  Future<void> setAskedServiceOpen({
    required String phone,
    required String date,
    required bool isOpen,
  }) async {
    await dB
        .collection('users')
        .doc(phone)
        .collection('askedServices')
        .doc(date)
        .set(<String, dynamic>{'isOpen': isOpen}, SetOptions(merge: true));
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

    final bool isNew = !(await applicationRef.get()).exists;

    final WriteBatch batch = dB.batch();
    batch.set(applicationRef, application.toJson(), SetOptions(merge: true));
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

  Future editAskedServiceDetails(String currentUserPhone,
      String askedServiceDate, String newDeatils) async {
    await dB
        .collection('users')
        .doc(currentUserPhone)
        .collection('askedServices')
        .doc(askedServiceDate)
        .update({
      'serviceDetails': newDeatils,
    });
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

  /// Deletes the account document **and** its subcollections.
  ///
  /// Firestore leaves subcollections behind when a parent document is deleted,
  /// so `goods` and `askedServices` used to survive account deletion forever and
  /// stay visible in the collection-group queries behind the home page.
  Future<void> deleteUser(String phoneNumber) async {
    final DocumentReference<Map<String, dynamic>> userRef =
        dB.collection('users').doc(phoneNumber);

    // Two levels down first: once the askedServices documents are gone there is
    // no way left to enumerate what was hanging underneath them.
    await _deleteAskedServiceSubcollections(userRef);

    for (final String subcollection in _userSubcollections) {
      await _deleteCollection(userRef.collection(subcollection));
    }

    await userRef.delete();
  }

  /// Clears `applications` and `plan` out of every one of this user's requests.
  ///
  /// Runs before the requests themselves are deleted, because a Firestore
  /// subcollection is only reachable through its parent's path — delete the
  /// parent first and these documents are still billed, still there, and no
  /// longer discoverable by any query this app can make.
  Future<void> _deleteAskedServiceSubcollections(
    DocumentReference<Map<String, dynamic>> userRef,
  ) async {
    final QuerySnapshot<Map<String, dynamic>> services =
        await userRef.collection('askedServices').get();

    for (final QueryDocumentSnapshot<Map<String, dynamic>> service
        in services.docs) {
      for (final String subcollection in _askedServiceSubcollections) {
        await _deleteCollection(service.reference.collection(subcollection));
      }
    }
  }

  /// Deletes every document in [collection] in batches.
  Future<void> _deleteCollection(
    CollectionReference<Map<String, dynamic>> collection, {
    int batchSize = 100,
  }) async {
    while (true) {
      final QuerySnapshot<Map<String, dynamic>> snapshot =
          await collection.limit(batchSize).get();
      if (snapshot.docs.isEmpty) return;

      final WriteBatch batch = dB.batch();
      for (final QueryDocumentSnapshot<Map<String, dynamic>> doc
          in snapshot.docs) {
        batch.delete(doc.reference);
      }
      await batch.commit();

      if (snapshot.docs.length < batchSize) return;
    }
  }
}
