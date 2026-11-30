// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import '../models/notification_model.dart';
import 'page.dart' show PageCursor;
import 'api_client.dart';
import 'secure_token_store.dart';

/// The signed-in user's own inbox: its pages, its badge, and what the user does to its rows —
/// the API's K1, K2, K4, K5 and K6. Writing a notice into somebody else's inbox is not here: the
/// server writes every notice, in the transaction of the act it announces.
abstract class NotificationsInbox {
  /// Rows fetched per page of the inbox.
  static const int pageSize = 20;

  /// Upper bound on the badge: it only has to answer "how many, roughly?", so
  /// the count stops here and the UI shows `20+` beyond it.
  static const int unreadBadgeCap = 20;

  /// One page, newest first; [startAfter] is the previous page's cursor.
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter});

  /// The badge: K2, a count asked once on listen and again at each [recount].
  Stream<UnreadSnapshot> watchUnreadCount(String phone);

  /// Asks the badge again — it does not follow changes by itself: what changed is asked again, a
  /// page — and the answer goes out on [watchUnreadCount]'s stream.
  void recount();

  /// The types muted on this device (NotificationPrefs): always none since 30 Nov 2026, the cubit tells the inbox an empty set and
  /// the badge request carries no `muted=`. The wire still carries it when given a set: the badge is counted on the server, which
  /// leaves them out when told (K2's `muted=`, W-8i1).
  Set<NotificationType> get muted;
  set muted(Set<NotificationType> types);

  Future<void> markAsRead({required String phone, required String id});

  /// How many were marked.
  Future<int> markAllAsRead(String phone);

  Future<void> delete({required String phone, required String id});
}

/// K1, K2, K4, K5 and K6 over the wire, all signed: an inbox is only ever its owner's. [phone]
/// is not sent — the bearer says whose inbox it is — and is taken only because the contract
/// still names it, from the Firestore store that keyed by it.
class NotificationsApi implements NotificationsInbox {
  NotificationsApi(this._client);

  factory NotificationsApi.fromEnvironment() =>
      NotificationsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// K1's page: the server allows up to 50.
  static const int pageSize = NotificationsInbox.pageSize;

  /// The stream the cubit holds now, or null when nobody listens.
  StreamController<UnreadSnapshot>? _badge;

  /// Bumped at each ask, so an answer overtaken by a later ask is dropped rather than drawn after
  /// it: two counts in flight can answer out of order.
  int _asked = 0;

  @override
  Set<NotificationType> muted = const <NotificationType>{};

  @override
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter}) async {
    final Object? after = startAfter?.token;
    final Map<String, dynamic> json = await _client.getJson('/notifications', auth: true, query: <String, Object?>{
      'limit': '$pageSize',
      if (after is String && after.isNotEmpty) 'cursor': after,
    });
    final Object? rows = json['items'];
    final List<NotificationModel> items = (rows is List ? rows : const <dynamic>[])
        .whereType<Map>()
        .where((Map m) => '${m['id'] ?? ''}'.isNotEmpty)
        .map((Map m) => NotificationModel.fromJson(m, id: '${m['id']}'))
        .toList();
    final Object? next = json['nextCursor'];
    final bool more = next is String && next.isNotEmpty;
    return NotificationsPageResult(
      notifications: items,
      cursor: more ? PageCursor(next) : null,
      completed: !more,
    );
  }

  @override
  Stream<UnreadSnapshot> watchUnreadCount(String phone) {
    late final StreamController<UnreadSnapshot> badge;
    badge = StreamController<UnreadSnapshot>(
      onListen: () {
        _badge = badge;
        recount();
      },
      onCancel: () {
        // An account switch cancels before it listens again: what the old one asked for is
        // dropped with it.
        if (identical(_badge, badge)) _badge = null;
      },
    );
    return badge.stream;
  }

  @override
  void recount() {
    final StreamController<UnreadSnapshot>? badge = _badge;
    if (badge == null) return;
    final int asked = ++_asked;
    bool current() => asked == _asked && identical(_badge, badge) && !badge.isClosed;
    // In the enum's order, each once: the server's pattern takes the names comma-joined, nothing else.
    final List<String> names = <String>[
      for (final NotificationType type in NotificationType.values)
        if (muted.contains(type)) type.wire,
    ];
    unawaited(_client
        .getJson('/notifications/unread', auth: true, query: <String, Object?>{
          if (names.isNotEmpty) 'muted': names.join(','),
        })
        .then((Map<String, dynamic> json) {
      if (!current()) return;
      final Object? raw = json['count'];
      final int count = raw is num ? raw.toInt() : 0;
      final bool capped = json['capped'] == true;
      // K2 counts to twenty-one to know there are more than twenty; the badge's count saturates
      // at twenty.
      badge.add(UnreadSnapshot.counted(
        count: capped && count > NotificationsInbox.unreadBadgeCap ? NotificationsInbox.unreadBadgeCap : count,
        capped: capped,
      ));
    }, onError: (Object error, StackTrace stack) {
      if (current()) badge.addError(error, stack);
    }));
  }

  @override
  Future<void> markAsRead({required String phone, required String id}) async {
    await _client.postJson('/notifications/${Uri.encodeComponent(id)}/read', const <String, dynamic>{},
        auth: true, noContent: true);
  }

  @override
  Future<int> markAllAsRead(String phone) async {
    final Map<String, dynamic> json =
        await _client.postJson('/notifications/read-all', const <String, dynamic>{}, auth: true);
    final Object? marked = json['marked'];
    return marked is num ? marked.toInt() : 0;
  }

  @override
  Future<void> delete({required String phone, required String id}) =>
      _client.delete('/notifications/${Uri.encodeComponent(id)}', auth: true);
}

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
  /// [NotificationsInbox.unreadBadgeCap].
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
  /// carried them; K2 answers a number alone ([UnreadSnapshot.counted]),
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
