// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/page.dart';
export 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/models/notification_model.dart';

/// One page of the inbox plus the cursor needed to ask for the next one.
class NotificationsPageResult {
  final List<NotificationModel> notifications;

  /// Snapshot to hand back as `startAfter` for the following page; `null` once
  /// there is nothing left.
  final PageCursor? cursor;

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

  /// Whether [unread] is every unread entry the count covers, so the badge can
  /// be counted again after the device's own filters. Firestore's listener
  /// carries them; the API's K2 answers a number alone ([UnreadSnapshot.counted]),
  /// counted on the server.
  final bool itemized;

  const UnreadSnapshot({
    required this.count,
    required this.capped,
    required this.unread,
  }) : itemized = true;

  /// A count with no rows behind it (K2).
  const UnreadSnapshot.counted({required this.count, required this.capped})
      : unread = const <NotificationModel>[],
        itemized = false;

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
class NotificationsFirestore implements NotificationsInbox {
  NotificationsFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never in the initializer list.
  ///
  /// `FirebaseFirestore.instance` throws if Firebase has not been initialised
  /// yet, and an initializer-list binding made that throw at *construction* —
  /// so building a cubit (which constructs these eagerly as field defaults)
  /// required a live Firebase before a single method was called. That turned an
  /// initialisation failure into a crash on a screen that may never touch the
  /// database, and it made the pure logic in the cubits untestable.
  ///
  /// Resolving on first use keeps injection working for tests and defers the
  /// throw to the call that actually needs a database.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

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
  @override
  Future<NotificationsPageResult> fetchPage({
    required String phone,
    PageCursor? startAfter,
  }) async {
    Query<Map<String, dynamic>> query =
        _inbox(phone).orderBy('createdAt', descending: true).limit(pageSize);
    if (startAfter != null) {
      query = query.startAfterDocument(startAfter.token as DocumentSnapshot<Object?>);
    }

    final QuerySnapshot<Map<String, dynamic>> snapshot = await query.get();

    // Never `.last` on an unchecked list: an empty page is end-of-data, not
    // `Bad state: No element`.
    if (snapshot.docs.isEmpty) return NotificationsPageResult.empty;

    return NotificationsPageResult(
      notifications: snapshot.docs.map(_toModel).toList(),
      cursor: PageCursor(snapshot.docs.last),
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
  @override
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

  /// Nothing: the listener above follows every change by itself.
  @override
  void recount() {}

  @override
  bool get followsChanges => true;

  /// Kept, never sent: this badge is counted on the device, after its own filter.
  @override
  Set<NotificationType> muted = const <NotificationType>{};

  /// Flips a single notification to read.
  ///
  /// Callers must skip already-read entries: re-writing `read: true` is a billed
  /// write that changes nothing.
  @override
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
  @override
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

  @override
  Future<void> delete({required String phone, required String id}) async {
    await _inbox(phone).doc(id).delete();
  }

  /// Writes a notification into [recipientPhone]'s inbox.
  ///
  /// This is how the app notifies one user about another user's action - e.g.
  /// after a customer rates a contractor, the rating flow calls this with the
  /// contractor's phone.
  ///
  /// One client write is the whole of it, and it buys both halves: the
  /// `onNotificationCreated` Cloud Function watches this subcollection and
  /// fans the same title and body out to the recipient's registered devices.
  /// A caller never touches a device token or FCM. See [NotificationModel].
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
    String? actorPhone,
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
      actorPhone: actorPhone,
    );

    final Map<String, dynamic> data = model.toJson();
    data['createdAt'] = FieldValue.serverTimestamp();
    await ref.set(data);

    return model;
  }

  /// [create], addressed by a [NotificationEvent] from the catalogue.
  ///
  /// Prefer this over [create] everywhere: it keeps the copy for an event in
  /// `NotificationEvents` instead of at the call site.
  Future<NotificationModel> createEvent({
    required String recipientPhone,
    required NotificationEvent event,
  }) {
    return create(
      recipientPhone: recipientPhone,
      type: event.type,
      title: event.title,
      body: event.body,
      targetId: event.targetId,
      targetType: event.targetType,
      actorPhone: event.actorPhone,
    );
  }

  /// Writes the same event into many inboxes in one batched commit.
  ///
  /// Used by the fan-outs where one action affects a group — a customer closing,
  /// editing or deleting a request has to reach everyone who applied to it.
  ///
  /// Still one billed write per recipient (Firestore has no bulk-write
  /// primitive), but a batch is a single round trip and applies atomically, so
  /// half the applicants cannot be told a request closed while the rest hear
  /// nothing. [recipients] is deduplicated and blank entries are dropped, so a
  /// caller may pass a raw list straight from a query.
  ///
  /// Returns the number of inboxes actually written to.
  Future<int> createEventForMany({
    required Iterable<String> recipients,
    required NotificationEvent event,
    String? excludePhone,
  }) async {
    final Set<String> targets = <String>{
      for (final String phone in recipients)
        if (phone.trim().isNotEmpty) phone.trim(),
    }..remove(excludePhone);

    if (targets.isEmpty) return 0;

    int written = 0;
    final List<String> ordered = targets.toList(growable: false);

    // Chunked for the same reason markAllAsRead is: Firestore hard-caps a batch
    // at 500 operations.
    for (int start = 0; start < ordered.length; start += _markAllBatchSize) {
      final int end = (start + _markAllBatchSize).clamp(0, ordered.length);
      final WriteBatch batch = dB.batch();

      for (final String phone in ordered.sublist(start, end)) {
        final DocumentReference<Map<String, dynamic>> ref = _inbox(phone).doc();
        final Map<String, dynamic> data = NotificationModel(
          id: ref.id,
          type: event.type,
          title: event.title,
          body: event.body,
          read: false,
          createdAt: DateTime.now(),
          targetId: event.targetId,
          targetType: event.targetType,
          actorPhone: event.actorPhone,
        ).toJson();
        data['createdAt'] = FieldValue.serverTimestamp();
        batch.set(ref, data);
      }

      await batch.commit();
      written += end - start;
    }

    return written;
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
