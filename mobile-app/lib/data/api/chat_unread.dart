// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart';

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
class ChatUnread extends ChangeNotifier {
  ChatUnread(this._read);

  factory ChatUnread.fromEnvironment() => ChatUnread.api(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// Over [client]: `GET /chats/unread`, signed; a body with no whole `unread` reads as 0.
  factory ChatUnread.api(ApiClient client) => ChatUnread(() async {
        final Map<String, dynamic> json = await client.getJson('/chats/unread', auth: true);
        final Object? n = json['unread'];
        return n is int ? n : 0;
      });

  final Future<int> Function() _read;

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
  int _reads = 0;

  /// 0 – [cap]. 0 draws no badge.
  int get count => _count;

  /// What the badge says: «99+» above [shownMax], else the number, else nothing.
  String? get label => _count <= 0 ? null : (_count > shownMax ? '$shownMax+' : '$_count');

  Future<void> refresh() async {
    final int read = ++_reads;
    try {
      final int n = await _read();
      if (read != _reads) return;
      _set(n);
    } catch (_) {
      // Keeps what it had.
    }
  }

  /// Signed out: the next account must not inherit this one's number.
  void clear() {
    _reads++;
    _set(0);
  }

  void _set(int n) {
    final int next = n < 0 ? 0 : (n > cap ? cap : n);
    if (next == _count) return;
    _count = next;
    notifyListeners();
  }
}
