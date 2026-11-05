// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'content_ref.dart';

/// Where a block list is kept beyond this device. The list itself is `BlockedUsers`'s, device-local
/// first; this is how it follows its owner: the API's M1–M3 (`BlockedApi`). A seam, so a test hands
/// the store a remote of its own.
abstract class BlockedRemote {
  /// Whom this owner has blocked, with a name to show where the server gives one ('' otherwise).
  /// The API reads the bearer's account; [ownerPhone] is not sent.
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone);

  Future<void> block({required String ownerPhone, required String blockedId});

  Future<void> unblock({required String ownerPhone, required String blockedId});

  /// Blocks whoever posted [content] (M2b), from a page that names nobody, and answers the account it blocked,
  /// which M3 lifts. A refusal throws as the API said it — content the caller cannot open (404, a hidden advert's
  /// as no advert's), the caller's own (409 `self`), the meter (429) — for the page to say: nothing is kept to send
  /// again, as nothing was held.
  Future<String> blockByContent(ContentRef content);
}

/// One blocked account: the API's account id, and the name «المحظورون» shows for it.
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
