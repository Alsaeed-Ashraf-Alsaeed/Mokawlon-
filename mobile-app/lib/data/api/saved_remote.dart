// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math';

/// Where a saved-items list is mirrored beyond this device. The list itself is `SavedIdStore`'s,
/// device-local first: a card decides whether to draw a filled heart or bookmark synchronously, and
/// a save that fails to mirror is never lost on the phone that made it. The mirror is how the list
/// follows its owner to a new device — Firestore's `users/{phone}/{collection}` on a Firebase build
/// (`FavouritesFirestore`), the API's L1–L3 on an API build (`SavedApi`), chosen by the store.
abstract class SavedRemote {
  /// Whether a write that failed is kept and sent again by the remote itself: Firestore's SDK
  /// does (its offline persistence, in order, across restarts); a plain request to the API does
  /// not, so the store keeps what is still to send ([SavedIdStore]).
  bool get keepsUnsentWrites;

  /// Every id this owner has saved. [ownerPhone] addresses Firestore's copy; the API reads the
  /// bearer's account and takes it only as the store's sign that somebody is signed in.
  Future<List<String>> fetchSaved(String ownerPhone);

  Future<void> save({required String ownerPhone, required String itemId});

  Future<void> unsave({required String ownerPhone, required String itemId});
}

/// Whether [id] is one of the API's own ids — a uuid, the only shape L2 and L3 take (they refuse
/// anything else with a 400). A phone, or a Firestore `phone|date`, is not one: it names nothing the
/// API serves. The one test of that shape, for the mirror, the store and the saved pages alike.
bool isApiId(String id) => _apiId.hasMatch(id);

final RegExp _apiId =
    RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', caseSensitive: false);

/// A new id of that shape, minted on the device for a thing the client names before the server
/// has seen it (a دفتر أفكار: N3 creates the book under the id it is sent). A version-4 uuid from
/// the platform's secure generator: 122 random bits, so two devices do not collide.
String mintApiId() {
  final List<int> b = List<int>.generate(16, (_) => _secure.nextInt(256));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  final String hex = b.map((int x) => x.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-'
      '${hex.substring(16, 20)}-${hex.substring(20)}';
}

final Random _secure = Random.secure();
