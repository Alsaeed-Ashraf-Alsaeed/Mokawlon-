// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G5, the app's half (server 73c95a0d by main2): the four review queues — properties, market
// listings, sponsored ads, requests — read by status. «قيد المراجعة» is the queue as it was
// (oldest first, unpaged, at most fifty); the other three are its HISTORY, newest changed first,
// paged by an opaque cursor that belongs to its own tab.

/// The tabs, in the order both front ends draw them. The labels are the old app's ads and
/// properties filters' (SponsoredAdFilter, PropertyFilter), agreed for all four kinds.
///
/// «المكتملة» (0425; owner, 12 Nov 2026: «the admin gets the closed or sold properties as published … add completed
/// section») is the properties' and the goods' only: an approved advert whose deal is done (sold or rented), which
/// «المنشورة» no longer lists. The sponsored adverts and the projects have no deal and no such tab ([withoutDeal]).
enum QueueTab {
  all('all', 'الكل'),
  pending('pending', 'قيد المراجعة'),
  published('published', 'المنشورة'),
  completed('completed', 'المكتملة'),
  rejected('rejected', 'المرفوضة');

  const QueueTab(this.wire, this.label);

  /// The route's `status`.
  final String wire;
  final String label;

  /// The tab a queue opens on.
  static const QueueTab first = QueueTab.pending;

  /// The tabs of a queue whose adverts have a deal (properties, goods): every one.
  static const List<QueueTab> withDeal = QueueTab.values;

  /// The tabs of a queue whose adverts have none (sponsored adverts, projects): the server's schema refuses «المكتملة» there.
  static const List<QueueTab> withoutDeal = <QueueTab>[all, pending, published, rejected];
}

/// One page of a tab: its rows, and the cursor for the next, null at the end.
class QueuePage<T> {
  const QueuePage(this.items, this.nextCursor);

  final List<T> items;
  final String? nextCursor;
}

/// The query a tab is read with. Pending takes no cursor (the route refuses one, `bad_cursor`).
Map<String, Object?> queueQuery(QueueTab tab, int limit, {String? cursor}) => <String, Object?>{
      'status': tab.wire,
      'limit': '$limit',
      if (tab != QueueTab.pending && cursor != null && cursor.isNotEmpty) 'cursor': cursor,
    };

/// A page read from the route's `{items, nextCursor}`, each item through [row]; a cursor that is
/// not a non-empty string ends the tab.
QueuePage<T> queuePageFrom<T>(Map<String, dynamic> json, T Function(Map<String, dynamic>) row) {
  final Object? items = json['items'];
  final Object? next = json['nextCursor'];
  return QueuePage<T>(
    <T>[
      for (final Object? item in items is List ? items : const <dynamic>[])
        if (item is Map) row(Map<String, dynamic>.from(item)),
    ],
    next is String && next.isNotEmpty ? next : null,
  );
}
