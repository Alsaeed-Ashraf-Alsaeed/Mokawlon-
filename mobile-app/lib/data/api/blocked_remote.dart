// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// Where a block list is kept beyond this device. The list itself is `BlockedUsers`'s, device-local
/// first; this is how it follows its owner — Firestore's `users/{phone}/blocked` on a Firebase build
/// (`ModerationFirestore`), the API's M1–M3 on an API build (`BlockedApi`), chosen by the store.
abstract class BlockedRemote {
  /// Whether the server's list is the whole list. The API's is: it is what hides a blocked person's
  /// rows (on the server, for whoever asks), so a block made or lifted on another device or on the
  /// site is the list, and this device's copy follows it. Firestore's is a mirror the app unions
  /// into, and the app filters by its own copy.
  bool get holdsTheList;

  /// Whom this owner has blocked, with a name to show where the server gives one ('' otherwise).
  /// [ownerPhone] addresses Firestore's copy; the API reads the bearer's account.
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone);

  Future<void> block({required String ownerPhone, required String blockedId});

  Future<void> unblock({required String ownerPhone, required String blockedId});
}

/// One blocked account: its key — a phone on a Firebase build, the API's account id on an API
/// build — and the name «المحظورون» shows for it.
class BlockedAccount {
  const BlockedAccount(this.id, {this.name = ''});

  final String id;
  final String name;
}

/// The server will never take this block: the account is not there (M2's 404) or is the owner's
/// own (its 409). Sending it again would be refused the same way.
class BlockRefused implements Exception {
  const BlockRefused(this.blockedId);

  final String blockedId;

  @override
  String toString() => 'BlockRefused($blockedId)';
}
