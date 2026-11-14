// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart';

import '../models/chat_tab.dart';
import 'api_client.dart';
import 'secure_token_store.dart';

/// The «المحادثات» tab's unread total (owner, 10 Nov 2026: a red badge on the tab), from
/// `GET /chats/unread` → `{ unread }`: the caller's alone, signed, capped at 100 by the server so the
/// badge reads «99+» and the number is exact only below it.
///
/// ONE READ PER EVENT, never a poll: the app opening, the app coming back to the front, a chat push
/// arriving while it is open, and a conversation marked read. A read that fails — no network, a lapsed
/// sign-in, an older server — keeps the number the badge already had and says nothing: a badge is not
/// worth an error toast.
///
/// A slow answer never lands over a later one: each read is numbered, and only the latest is kept
/// (the same guard the queue's filters use).
///
/// The same read counts each tab of the chats page ([tabs]; PLAN §6.4, §19.4): J8's `tabs`, ten numbers, one per top tab and
/// chip, each capped at 100 by the server. They come from the server, never from the rows a page happens to hold.
class ChatUnread extends ChangeNotifier {
  /// [read] answers the total alone: no tab is counted.
  ChatUnread(Future<int> Function() read) : _read = (() async => ChatUnreadRead(await read()));

  /// [read] answers the total and the tabs.
  ChatUnread.withTabs(Future<ChatUnreadRead> Function() read) : _read = read;

  factory ChatUnread.fromEnvironment() => ChatUnread.api(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// Over [client]: `GET /chats/unread`, signed; a body with no whole `unread` reads as 0, and one with no `tabs` (a server
  /// before them) counts no tab.
  factory ChatUnread.api(ApiClient client) => ChatUnread.withTabs(() async {
        final Map<String, dynamic> json = await client.getJson('/chats/unread', auth: true);
        final Object? n = json['unread'];
        return ChatUnreadRead(n is int ? n : 0, tabs: ChatUnreadTabs.fromWire(json['tabs']));
      });

  final Future<ChatUnreadRead> Function() _read;

  /// The server's cap, and the number above which the badge says «99+».
  static const int cap = 100;
  static const int shownMax = 99;

  static ChatUnread? _shared;

  /// The app's one counter; a test replaces it.
  static ChatUnread get shared => _shared ??= ChatUnread.fromEnvironment();
  @visibleForTesting
  static set shared(ChatUnread? value) => _shared = value;

  /// [refresh] on the shared counter, for the places that must never fail: a missing API address, no
  /// secure storage (a test), anything. The badge simply stays as it was.
  static void refreshShared() {
    try {
      unawaited(shared.refresh());
    } catch (_) {}
  }

  /// [clear] on the shared counter, as safe as [refreshShared]: a shell opening for a guest, or for another
  /// account on the same device, must not draw the last account's number while its own read is out.
  static void clearShared() {
    try {
      shared.clear();
    } catch (_) {}
  }

  int _count = 0;
  ChatUnreadTabs? _tabs;
  int _reads = 0;

  /// 0 – [cap]. 0 draws no badge.
  int get count => _count;

  /// What the badge says: «99+» above [shownMax], else the number, else nothing.
  String? get label => _count <= 0 ? null : (_count > shownMax ? '$shownMax+' : '$_count');

  /// Each tab's count as the last read said it; null until a read names them (and from a server that does not).
  ChatUnreadTabs? get tabs => _tabs;

  /// [tab]'s count, 0 – [cap]; 0 where none is known.
  int countOf(ChatTab tab) => _tabs?.of(tab) ?? 0;

  /// What a count says on the page: «99+» above [shownMax], else the number, else nothing.
  static String? labelOf(int n) => n <= 0 ? null : (n > shownMax ? '$shownMax+' : '$n');

  Future<void> refresh() async {
    final int read = ++_reads;
    try {
      final ChatUnreadRead n = await _read();
      if (read != _reads) return;
      _set(n.unread, n.tabs);
    } catch (_) {
      // Keeps what it had.
    }
  }

  /// Signed out: the next account must not inherit this one's number.
  void clear() {
    _reads++;
    _set(0, null);
  }

  void _set(int n, ChatUnreadTabs? tabs) {
    final int next = _capped(n);
    if (next == _count && tabs == _tabs) return;
    _count = next;
    _tabs = tabs;
    notifyListeners();
  }

  static int _capped(int n) => n < 0 ? 0 : (n > cap ? cap : n);
}

/// One J8 answer: the total, and each tab's count when the server sends them.
class ChatUnreadRead {
  const ChatUnreadRead(this.unread, {this.tabs});

  final int unread;
  final ChatUnreadTabs? tabs;
}

/// J8's `tabs` (PLAN §6.4): `{open: {all, property, listing, request, people}, agreed: {…}, readOnly: {…}}`, one row per top
/// tab by its [ChatTabState.wire], each a whole number capped at [ChatUnread.cap]; the `closed` row the server still sends for
/// the two-tab build is no tab here. A number that is missing or not whole counts 0.
@immutable
class ChatUnreadTabs {
  const ChatUnreadTabs(this._counts);

  final Map<ChatTab, int> _counts;

  int of(ChatTab tab) => _counts[tab] ?? 0;

  /// The `tabs` object, or null when there is none (a server before it).
  static ChatUnreadTabs? fromWire(Object? json) {
    if (json is! Map) return null;
    final Map<ChatTab, int> counts = <ChatTab, int>{};
    for (final ChatTabState state in ChatTabState.values) {
      final Object? row = json[state.wire];
      if (row is! Map) continue;
      for (final ChatTabKind kind in ChatTabKind.values) {
        final Object? n = row[kind.wire];
        if (n is int) counts[ChatTab(state, kind)] = ChatUnread._capped(n);
      }
    }
    return ChatUnreadTabs(Map<ChatTab, int>.unmodifiable(counts));
  }

  @override
  bool operator ==(Object other) =>
      other is ChatUnreadTabs &&
      other._counts.length == _counts.length &&
      _counts.entries.every((MapEntry<ChatTab, int> e) => other._counts[e.key] == e.value);

  @override
  int get hashCode => Object.hashAllUnordered(_counts.entries.map((MapEntry<ChatTab, int> e) => Object.hash(e.key, e.value)));
}
