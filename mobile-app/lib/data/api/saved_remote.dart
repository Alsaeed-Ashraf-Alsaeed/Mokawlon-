// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// Where a saved-items list is mirrored beyond this device. The list itself is `SavedIdStore`'s,
/// device-local first: a card decides whether to draw a filled heart or bookmark synchronously, and
/// a save that fails to mirror is never lost on the phone that made it. The mirror is how the list
/// follows its owner to a new device — Firestore's `users/{phone}/{collection}` on a Firebase build
/// (`FavouritesFirestore`), the API's L1–L3 on an API build (`SavedApi`), chosen by the store.
abstract class SavedRemote {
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
