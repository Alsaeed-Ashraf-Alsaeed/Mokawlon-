// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';

import '../../api/saved_remote.dart';

/// Mirror of one user's saved-items list.
///
/// Stored at `users/{ownerPhone}/{collection}/{itemId}` — the item's own id
/// **is** the document id, so saving twice is idempotent and unsaving is a
/// single delete with no query.
///
/// [collection] is what makes this serve both shortlists: `saved` for
/// contractors (id = their phone) and `savedGoods` for listings (id =
/// `ownerPhone|date`, since a listing is only unique within its seller).
///
/// The authoritative copy for rendering is the local one in [SavedContractors]:
/// a card has to know whether it is saved while the list is scrolling past, and
/// an async check per card would both cost reads and flicker. This exists only
/// so a shortlist follows the user to a new device — on a Firebase build; an API
/// build mirrors to L1–L3 instead (`SavedApi`), and the store chooses.
class FavouritesFirestore implements SavedRemote {
  FavouritesFirestore({
    this.collection = 'saved',
    FirebaseFirestore? firestore,
  }) : _injectedDb = firestore;

  /// Subcollection under the owner's user document.
  final String collection;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never in the initializer list — same reason as every other
  /// data class here: constructing one must not require a live Firebase.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> _saved(String ownerPhone) =>
      dB.collection('users').doc(ownerPhone).collection(collection);

  /// The SDK's offline persistence keeps a failed write and sends it later, in order.
  @override
  bool get keepsUnsentWrites => true;

  /// Every item id this user has saved.
  ///
  /// Capped: a shortlist is a shortlist. The cap bounds the read on a cold
  /// launch rather than expressing a product rule.
  @override
  Future<List<String>> fetchSaved(String ownerPhone) async {
    if (ownerPhone.isEmpty) return const <String>[];
    final QuerySnapshot<Map<String, dynamic>> snapshot =
        await _saved(ownerPhone).limit(200).get();
    return snapshot.docs.map((doc) => doc.id).toList();
  }

  @override
  Future<void> save({
    required String ownerPhone,
    required String itemId,
  }) async {
    await _saved(ownerPhone).doc(itemId).set(
      <String, dynamic>{'savedAt': DateTime.now().toString()},
      SetOptions(merge: true),
    );
  }

  @override
  Future<void> unsave({
    required String ownerPhone,
    required String itemId,
  }) async {
    await _saved(ownerPhone).doc(itemId).delete();
  }
}
