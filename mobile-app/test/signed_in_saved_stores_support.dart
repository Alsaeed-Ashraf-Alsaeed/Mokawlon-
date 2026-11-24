// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The shared saved stores with somebody signed in, for the tests of a screen that reads them. A guest saves nothing (the owner,
// 24 Nov 2026), so a test that needs a saved heart is an ACCOUNT's: its stores are loaded for it and mirror to a server that
// takes everything, so no test reaches for a network.
import 'package:real_state/data/api/saved_remote.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';

/// Declared in backend/etl/fixtures/known-numbers.txt.
const String kSavedTestAccount = '+966552160053';

/// L1–L3 that take everything and hold nothing.
class TakesEverything implements SavedRemote {
  @override
  Future<List<String>> fetchSaved(String ownerPhone) async => const <String>[];

  @override
  Future<void> save({required String ownerPhone, required String itemId}) async {}

  @override
  Future<void> unsave({required String ownerPhone, required String itemId}) async {}
}

/// Empties [stores] and loads them for [kSavedTestAccount], mirroring to [TakesEverything].
Future<void> signInSavedStores(Iterable<SavedIdStore> stores) async {
  for (final SavedIdStore store in stores) {
    store.remoteForTesting = TakesEverything();
    store.clearInMemory();
    await store.load(owner: kSavedTestAccount);
  }
}

/// Gives [stores] their own API again.
void forgetSavedTestRemotes(Iterable<SavedIdStore> stores) {
  for (final SavedIdStore store in stores) {
    store.remoteForTesting = null;
  }
}
