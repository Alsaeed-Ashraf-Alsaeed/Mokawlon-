// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';

import '../../api/ideabooks_remote.dart';
import '../../models/idea_model.dart';

/// Mirror of one user's دفاتر أفكار, at `users/{phone}/ideabooks/{bookId}`.
///
/// Built to the same shape as [FavouritesFirestore] and for the same reason:
/// the copy the UI renders is the local one in [IdeabooksStore], because a
/// gallery tile has to decide whether to draw a filled bookmark while the grid
/// is scrolling past. This exists so a book survives a new phone.
///
/// One document per book, with the photos embedded in it. A subcollection per
/// book would be the textbook shape and would cost a read per photo on every
/// open; a book is bounded at [kMaxIdeabookItems] precisely so it does not have
/// to be.
///
/// The Firebase build's [IdeabooksRemote]; the API build's is `IdeabooksApi`.
class IdeabooksFirestore implements IdeabooksRemote {
  IdeabooksFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never in the initializer list — same reason as every other
  /// data class here: constructing one must not require a live Firebase.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> _books(String ownerPhone) =>
      dB.collection('users').doc(ownerPhone).collection('ideabooks');

  /// A book's id here is the document's, minted on the device as it always was.
  @override
  bool get keysAreApiIds => false;

  /// Every book, as [fetchAll] reads them — one query, the same documents as before; the store
  /// keeps the newer of each pair. Nothing here was migrated, so no id maps to another.
  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async =>
      IdeabooksPull(books: await fetchAll(ownerPhone));

  /// Every book this user has, newest first.
  ///
  /// Capped at [kMaxIdeabooks], which is also what the store enforces on
  /// create — so the cap bounds the cold-launch read without ever truncating a
  /// list somebody legitimately built.
  Future<List<Ideabook>> fetchAll(String ownerPhone) async {
    if (ownerPhone.isEmpty) return const <Ideabook>[];
    final QuerySnapshot<Map<String, dynamic>> snapshot =
        await _books(ownerPhone).limit(kMaxIdeabooks).get();
    return snapshot.docs
        .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
            Ideabook.fromJson(<String, dynamic>{...doc.data(), 'id': doc.id}))
        .where((Ideabook book) => book.id.isNotEmpty)
        .toList();
  }

  /// Writes the whole book.
  ///
  /// A whole-document write rather than a field update, because every mutation
  /// the UI offers — save, unsave, note, rename — changes the `items` array,
  /// and Firestore has no way to edit one element of an array in place. The
  /// book is small by construction, so this is one small write either way.
  @override
  Future<String?> save({
    required String ownerPhone,
    required Ideabook book,
  }) async {
    if (ownerPhone.isEmpty || book.id.isEmpty) return null;
    await _books(ownerPhone).doc(book.id).set(book.toJson());
    return null;
  }

  @override
  Future<void> delete({
    required String ownerPhone,
    required String bookId,
  }) async {
    if (ownerPhone.isEmpty || bookId.isEmpty) return;
    await _books(ownerPhone).doc(bookId).delete();
  }
}
