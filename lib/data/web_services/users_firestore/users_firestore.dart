import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/data/models/json_parsing.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/data/models/service_application_model.dart';

import '../../models/comment_model.dart';
import '../../models/company_model.dart';
import '../../models/good_model.dart';
import '../../models/hire_record.dart';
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
    // The saved-contractors mirror. Local-first too, but the copy on the server
    // is this user's data and Firestore will happily keep it alive under a
    // deleted parent forever.
    'saved',
    // The saved-listings mirror, for the same reason.
    'savedGoods',
    // The دفاتر أفكار mirror. Same reasoning again, and this one holds the most
    // data of the three: a full book carries sixty photo records.
    'ideabooks',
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
    QuerySnapshot querySnapshot = await dB
        .collection('users')
        .where('phone', isEqualTo: phone)
        .limit(1)
        .get();

    return querySnapshot.docs.isNotEmpty;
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
        if (location != null) {
          query = query.where('location', isEqualTo: location);
        }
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
        if (location != null) {
          query = query.where('location', isEqualTo: location);
        }
        // Same ordering, and therefore the same composite indexes, as
        // [paginateAllWorkers] — see `firestore.indexes.json`. Reusing them is
        // why this feed needed no new index, and a missing index has already
        // taken a whole tab of this app down for every user.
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
        if (location != null && location.isNotEmpty && location != 'الكل') {
          query = query.where('location', isEqualTo: location);
        }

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
    await dB
        .collection('verificationRequests')
        .doc(request.contractorPhone)
        .set(request.toJson());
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
  /// `arrayUnion` with a stable [jobId], so replaying this — a retry, a second
  /// device, a transaction the caller re-ran — cannot inflate the number. That
  /// matters more here than almost anywhere else in the app: this figure is
  /// social proof shown to customers deciding who to hire, and a count that can
  /// be double-written is a count that can be gamed.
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

    await dB.collection('users').doc(contractorPhone).set(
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

  Future addRating(
      {required String workerPhone,
      required RateModel rateModel}) async {
    if (workerPhone.isEmpty) {
      throw ArgumentError('Rating a contractor requires their phone.');
    }
    final DocumentReference<Map<String, dynamic>> workerRef =
        dB.collection('users').doc(workerPhone);
    final Map<String, dynamic> newRating =
        Map<String, dynamic>.from(rateModel.toJson());

    await dB.runTransaction((Transaction transaction) async {
      final DocumentSnapshot<Map<String, dynamic>> snapshot =
          await transaction.get(workerRef);
      if (!snapshot.exists) {
        throw StateError(
          'Cannot rate $workerPhone: user document no longer exists.',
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

  /// The contractor's public answer to one review on their own profile.
  ///
  /// Addressed by rater phone + review timestamp, which is the same pair
  /// [addRating] already treats as a review's identity, because the reviews
  /// live in an array on the user document and an array element has no id of
  /// its own. Both are needed: one customer may review the same contractor
  /// again after a second job.
  ///
  /// A transaction, not an `arrayRemove`/`arrayUnion` pair: those are two
  /// operations, and a review that lost the race between them would be deleted
  /// outright. Replying never touches `rate`, so `commulativeRating` is left
  /// exactly as it was.
  Future<void> replyToRating({
    required String workerPhone,
    required String raterPhone,
    required String ratingDate,
    required String reply,
  }) async {
    if (workerPhone.isEmpty) {
      throw ArgumentError('Replying to a review requires the contractor.');
    }
    final DocumentReference<Map<String, dynamic>> workerRef =
        dB.collection('users').doc(workerPhone);
    final String trimmed = reply.trim();

    await dB.runTransaction((Transaction transaction) async {
      final DocumentSnapshot<Map<String, dynamic>> snapshot =
          await transaction.get(workerRef);
      if (!snapshot.exists) {
        throw StateError(
          'Cannot reply on $workerPhone: user document no longer exists.',
        );
      }

      final List<dynamic> assessments = asList(snapshot.data()?['assessments']);
      bool found = false;
      for (int i = 0; i < assessments.length; i++) {
        final dynamic stored = assessments[i];
        if (stored is! Map) continue;
        if (stored['rateAdderPhone'] != raterPhone) continue;
        if (stored['date'] != ratingDate) continue;

        final Map<String, dynamic> updated =
            Map<String, dynamic>.from(stored);
        updated['reply'] = trimmed;
        updated['replyDate'] = DateTime.now().toString();
        assessments[i] = updated;
        found = true;
        break;
      }

      // Silently writing the whole array back would be a no-op that reads as
      // success. The review was deleted, or this build is addressing it wrong.
      if (!found) {
        throw StateError('That review is no longer on this profile.');
      }

      transaction.update(workerRef, <String, dynamic>{
        'assessments': assessments,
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

    final Map<String, dynamic> payload = application.toJson();
    if (!isNew) {
      // A re-file is the contractor editing their words and their numbers. It
      // is NOT them rescheduling the site visit, and it is NOT them undoing a
      // decision the customer already made — yet the fresh model serialises
      // both at their defaults, and merging those over the stored document
      // did exactly that: a confirmed visit blanked, and an *approved* offer
      // silently reset to pending, which `onApplicationApproved` then read as
      // a withdrawal and answered by deleting the customer's hire record (and
      // with it their right to review). The arranged visit always survives an
      // edit; an approval always survives an edit; a withdrawn offer being
      // re-filed genuinely is a fresh pending offer, so that one does reset.
      payload.remove('visitAt');
      payload.remove('visitStatus');
      payload.remove('visitProposedBy');
      if (existing.data()?['status'] ==
          ServiceApplicationStatus.approved.name) {
        payload.remove('status');
      }
    }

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

  /// Records that [customerPhone] hired a contractor, so the profile screen can
  /// ask "may this person review them?" in one read. See [HireRecord].
  ///
  /// Idempotent: the contractor's phone is the document id, and re-hiring for a
  /// later project overwrites the record rather than adding a second one.
  Future<void> recordHire({
    required String customerPhone,
    required HireRecord hire,
  }) async {
    if (customerPhone.isEmpty || hire.contractorPhone.isEmpty) return;
    final Map<String, dynamic> payload =
        Map<String, dynamic>.from(hire.toJson());
    // Accumulated, never replaced. `onApplicationApproved` writes the same
    // union server-side; a plain `set` from here would drop the projects the
    // trigger had already recorded and, with them, the customer's right to
    // review those jobs. See `HireRecord.serviceDates`.
    payload['serviceDates'] = FieldValue.arrayUnion(<String>[hire.serviceDate]);
    await _hires(customerPhone).doc(hire.contractorPhone).set(
          payload,
          SetOptions(merge: true),
        );
  }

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
