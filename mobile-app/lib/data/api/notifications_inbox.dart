// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import '../models/notification_model.dart';
import '../web_services/users_firestore/notifications_firestore.dart'
    show NotificationsFirestore, NotificationsPageResult, PageCursor, UnreadSnapshot;
import 'api_client.dart';
import 'secure_token_store.dart';

/// The signed-in user's own inbox: its pages, its badge, and what the user does to its rows.
/// Firestore until the read flip, the API's K1, K2, K4, K5 and K6 on an API build — chosen by
/// the cubit, as the other stores are. Writing a notice into somebody else's inbox is not here:
/// on an API build the server writes every notice it has a twin for, and the app's own writes
/// still go to Firestore ([NotificationsFirestore.create]).
abstract class NotificationsInbox {
  /// One page, newest first; [startAfter] is the previous page's cursor.
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter});

  /// The badge. Firestore's is a live query that follows every change by itself and carries the
  /// unread rows it counted ([UnreadSnapshot.itemized]); the API's is K2, a count asked once on
  /// listen and again at each [recount].
  Stream<UnreadSnapshot> watchUnreadCount(String phone);

  /// Asks the badge again, for a store whose badge does not follow changes by itself: the answer
  /// goes out on [watchUnreadCount]'s stream. Nothing on Firestore, whose listener already has.
  void recount();

  /// Whether the badge follows every change by itself — Firestore's live query, which also hands
  /// the cubit each new row. The API's does not: what changed is asked again ([recount], a page).
  bool get followsChanges;

  /// The types muted on this device (NotificationPrefs). The API's badge is counted on the server,
  /// which leaves them out when told (K2's `muted=`, W-8i1); Firestore's is counted on the device,
  /// after its own filter, and keeps them unsent.
  Set<NotificationType> get muted;
  set muted(Set<NotificationType> types);

  Future<void> markAsRead({required String phone, required String id});

  /// How many were marked.
  Future<int> markAllAsRead(String phone);

  Future<void> delete({required String phone, required String id});
}

/// K1, K2, K4, K5 and K6 over the wire, all signed: an inbox is only ever its owner's. [phone]
/// is not sent — the bearer says whose inbox it is — and is taken only to keep the contract
/// Firestore's store keys by.
class NotificationsApi implements NotificationsInbox {
  NotificationsApi(this._client);

  factory NotificationsApi.fromEnvironment() =>
      NotificationsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// K1's page, as Firestore's: the server allows up to 50.
  static const int pageSize = NotificationsFirestore.pageSize;

  /// The stream the cubit holds now, or null when nobody listens.
  StreamController<UnreadSnapshot>? _badge;

  /// Bumped at each ask, so an answer overtaken by a later ask is dropped rather than drawn after
  /// it: two counts in flight can answer out of order.
  int _asked = 0;

  @override
  bool get followsChanges => false;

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
      // at twenty, as Firestore's does, so the bell and its spoken label say what they say there.
      badge.add(UnreadSnapshot.counted(
        count: capped && count > NotificationsFirestore.unreadBadgeCap ? NotificationsFirestore.unreadBadgeCap : count,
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
