import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/models/notification_model.dart';

/// One page of the inbox plus the cursor needed to ask for the next one.
class NotificationsPageResult {
  final List<NotificationModel> notifications;

  /// Snapshot to hand back as `startAfter` for the following page; `null` once
  /// there is nothing left.
  final DocumentSnapshot<Map<String, dynamic>>? cursor;

  /// `true` once the server has nothing more to give, so a list that is scrolled
  /// to the bottom stops issuing (billed) queries entirely.
  final bool completed;

  const NotificationsPageResult({
    required this.notifications,
    required this.cursor,
    required this.completed,
  });

  static const NotificationsPageResult empty = NotificationsPageResult(
    notifications: <NotificationModel>[],
    cursor: null,
    completed: true,
  );
}

/// What the badge listener reports on every change.
class UnreadSnapshot {
  /// Number of unread entries, saturating at
  /// [NotificationsFirestore.unreadBadgeCap].
  final int count;

  /// `true` when the real number may be higher than [count] (the query hit its
  /// limit), so the UI renders `20+` instead of a precise figure.
  final bool capped;

  /// The unread documents themselves.
  ///
  /// They were already paid for by the badge listener, so the cubit merges them
  /// straight into the inbox list instead of spending a second read on the same
  /// documents.
  final List<NotificationModel> unread;

  const UnreadSnapshot({
    required this.count,
    required this.capped,
    required this.unread,
  });

  static const UnreadSnapshot none = UnreadSnapshot(
    count: 0,
    capped: false,
    unread: <NotificationModel>[],
  );
}

/// Data access for `users/{phone}/notifications`.
///
/// Users are keyed by phone string (`+9665...`); there is no Firebase Auth in
/// this app, so every method takes the phone explicitly rather than reading an
/// ambient uid.
///
/// Reads and writes here are a live billing concern, so every method is written
/// against a read budget:
///
/// * the inbox is paginated ([pageSize] documents per request, cursor-based),
/// * the badge never streams the whole collection (see [watchUnreadCount]),
/// * "mark all as read" is one batched commit per [_markAllBatchSize] documents
///   rather than one write per notification,
/// * deep-link resolution costs exactly one document read, and only on tap.
class NotificationsFirestore {
  NotificationsFirestore({FirebaseFirestore? firestore})
      : dB = firestore ?? FirebaseFirestore.instance;

  final FirebaseFirestore dB;

  /// Documents fetched per page of the inbox.
  static const int pageSize = 20;

  /// Upper bound on the badge query.
  ///
  /// The badge only has to answer "how many, roughly?", so the listener stops
  /// counting here and the UI shows `20+` beyond it.
  static const int unreadBadgeCap = 20;

  /// Firestore hard-caps a batch at 500 operations; stay under it.
  static const int _markAllBatchSize = 400;

  CollectionReference<Map<String, dynamic>> _inbox(String phone) {
    if (phone.isEmpty) {
      throw ArgumentError.value(
        phone,
        'phone',
        'Notifications require a signed-in user (a non-empty phone).',
      );
    }
    return dB.collection('users').doc(phone).collection('notifications');
  }

  /// One page of the newest-first inbox.
  ///
  /// Pass the previous result's [NotificationsPageResult.cursor] as [startAfter]
  /// to advance. The cursor is returned to the caller instead of being cached in
  /// a field because two screens holding one shared cursor is exactly what made
  /// the older list queries skip and duplicate pages.
  Future<NotificationsPageResult> fetchPage({
    required String phone,
    DocumentSnapshot<Map<String, dynamic>>? startAfter,
  }) async {
    Query<Map<String, dynamic>> query =
        _inbox(phone).orderBy('createdAt', descending: true).limit(pageSize);
    if (startAfter != null) {
      query = query.startAfterDocument(startAfter);
    }

    final QuerySnapshot<Map<String, dynamic>> snapshot = await query.get();

    // Never `.last` on an unchecked list: an empty page is end-of-data, not
    // `Bad state: No element`.
    if (snapshot.docs.isEmpty) return NotificationsPageResult.empty;

    return NotificationsPageResult(
      notifications: snapshot.docs.map(_toModel).toList(),
      cursor: snapshot.docs.last,
      // A short page already proves the end of the data - no `count()`
      // aggregation, which would be a second billed operation per page.
      completed: snapshot.docs.length < pageSize,
    );
  }

  /// Live unread count for the bell badge.
  ///
  /// Deliberately **not** a snapshot of the whole collection: a user with a
  /// thousand notifications would otherwise pay a thousand document reads on
  /// every app launch just to render a number. Two cheaper options were
  /// considered:
  ///
  /// 1. **A counter document** (`users/{phone}.unreadCount`) kept with
  ///    `FieldValue.increment`. One read per launch - the cheapest possible -
  ///    but every producer of a notification then has to maintain the counter
  ///    transactionally, and any missed decrement leaves a badge that never
  ///    clears. With no server to repair drift (Cloud Functions cannot be
  ///    deployed while billing is closed) that failure mode is permanent and
  ///    user-visible.
  /// 2. **A capped query**, used here: `where('read', == false).limit(20)`
  ///    costs at most 20 reads on attach and then only the deltas, is
  ///    self-healing because it is derived from the documents themselves, and
  ///    "20+" is all a badge needs to say. It also carries the unread documents
  ///    for free, which [UnreadSnapshot.unread] passes on to the inbox list.
  ///
  /// There is intentionally no `orderBy` here: combining an equality filter with
  /// an order on a different field requires a composite index, which has to be
  /// created by hand in the console. A badge does not need ordering, and a
  /// missing index would fail *in production only*.
  ///
  /// This is a stream, not a poll - it must be cancelled by its subscriber.
  Stream<UnreadSnapshot> watchUnreadCount(String phone) {
    return _inbox(phone)
        .where('read', isEqualTo: false)
        .limit(unreadBadgeCap)
        .snapshots()
        .map((QuerySnapshot<Map<String, dynamic>> snapshot) {
      final List<QueryDocumentSnapshot<Map<String, dynamic>>> docs =
          snapshot.docs;
      return UnreadSnapshot(
        count: docs.length,
        capped: docs.length >= unreadBadgeCap,
        unread: docs.map(_toModel).toList(),
      );
    });
  }

  /// Flips a single notification to read.
  ///
  /// Callers must skip already-read entries: re-writing `read: true` is a billed
  /// write that changes nothing.
  Future<void> markAsRead({required String phone, required String id}) async {
    await _inbox(phone).doc(id).update(<String, dynamic>{'read': true});
  }

  /// Marks every unread notification as read and returns how many were touched.
  ///
  /// Batched: one commit per [_markAllBatchSize] documents instead of a loop of
  /// individual writes. The writes are still billed per document (Firestore has
  /// no bulk-update primitive), but a batch is a single round trip and is
  /// applied atomically, so a dropped connection cannot leave half the inbox in
  /// a state the badge disagrees with.
  Future<int> markAllAsRead(String phone) async {
    final CollectionReference<Map<String, dynamic>> inbox = _inbox(phone);
    int updated = 0;

    while (true) {
      final QuerySnapshot<Map<String, dynamic>> snapshot = await inbox
          .where('read', isEqualTo: false)
          .limit(_markAllBatchSize)
          .get();
      if (snapshot.docs.isEmpty) return updated;

      final WriteBatch batch = dB.batch();
      for (final QueryDocumentSnapshot<Map<String, dynamic>> doc
          in snapshot.docs) {
        batch.update(doc.reference, <String, dynamic>{'read': true});
      }
      await batch.commit();
      updated += snapshot.docs.length;

      // A short page means the query drained the unread set.
      if (snapshot.docs.length < _markAllBatchSize) return updated;
    }
  }

  Future<void> delete({required String phone, required String id}) async {
    await _inbox(phone).doc(id).delete();
  }

  /// Writes a notification into [recipientPhone]'s inbox.
  ///
  /// This is how the app notifies one user about another user's action - e.g.
  /// after a customer rates a contractor, the rating flow calls this with the
  /// contractor's phone. It is a plain client write; there is no push delivery
  /// and no server involved (see the TODO on [NotificationModel]).
  ///
  /// Returns the model as it will appear locally. `createdAt` is written with
  /// [FieldValue.serverTimestamp] so ordering cannot be skewed by a wrong device
  /// clock; the returned copy carries the local time, which is only ever used
  /// for optimistic display.
  Future<NotificationModel> create({
    required String recipientPhone,
    required NotificationType type,
    required String title,
    required String body,
    String? targetId,
    String? targetType,
  }) async {
    final DocumentReference<Map<String, dynamic>> ref =
        _inbox(recipientPhone).doc();

    final NotificationModel model = NotificationModel(
      id: ref.id,
      type: type,
      title: title,
      body: body,
      read: false,
      createdAt: DateTime.now(),
      targetId: targetId,
      targetType: targetType,
    );

    final Map<String, dynamic> data = model.toJson();
    data['createdAt'] = FieldValue.serverTimestamp();
    await ref.set(data);

    return model;
  }

  /// Resolves a `good` deep link - exactly one document read, on tap only.
  ///
  /// Returns `null` when the good has since been deleted, which is a normal
  /// outcome for an old notification rather than an error.
  Future<GoodModel?> fetchGood({
    required String ownerPhone,
    required String date,
  }) async {
    final DocumentSnapshot<Map<String, dynamic>> snapshot = await dB
        .collection('users')
        .doc(ownerPhone)
        .collection('goods')
        .doc(date)
        .get();

    final Map<String, dynamic>? data = snapshot.data();
    if (data == null) return null;
    return GoodModel.fromJson(data);
  }

  /// Resolves a `request` deep link - exactly one document read, on tap only.
  Future<AskedService?> fetchAskedService({
    required String customerPhone,
    required String date,
  }) async {
    final DocumentSnapshot<Map<String, dynamic>> snapshot = await dB
        .collection('users')
        .doc(customerPhone)
        .collection('askedServices')
        .doc(date)
        .get();

    final Map<String, dynamic>? data = snapshot.data();
    if (data == null) return null;
    return AskedService.fromJson(data);
  }

  static NotificationModel _toModel(
    DocumentSnapshot<Map<String, dynamic>> doc,
  ) {
    return NotificationModel.fromJson(
      doc.data() ?? <String, dynamic>{},
      id: doc.id,
    );
  }
}
