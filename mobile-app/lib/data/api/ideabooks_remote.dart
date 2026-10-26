// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/idea_model.dart';

/// Where the دفاتر أفكار are mirrored beyond this device. The shelf itself is `IdeabooksStore`'s,
/// device-local first, for the reasons set out there; the mirror is how a book follows its owner
/// to a new device — Firestore's `users/{phone}/ideabooks` on a Firebase build
/// (`IdeabooksFirestore`), the API's N1–N4 on an API build (`IdeabooksApi`), chosen by the store.
abstract class IdeabooksRemote {
  /// Whether this mirror keys a book by the API's own ids (`isApiId`). Then a book this device
  /// still holds under a Firestore-era id is sent nothing until [pull] has said which of the
  /// server's books it is, and a new book is minted one (`mintApiId`).
  bool get keysAreApiIds;

  /// The owner's books that are new to this device or newer than its copy — [mine] is this
  /// device's books' ids and `updatedAt`s — and, for a book held here under a Firestore-era id,
  /// the id the server holds its migrated copy under. [ownerPhone] addresses Firestore's copy;
  /// the API reads the bearer's account.
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine);

  /// Writes the whole book. Answers the `updatedAt` the server stamped, where it stamps one.
  /// Throws [IdeabookIdTaken] when the id is another account's.
  Future<String?> save({required String ownerPhone, required Ideabook book});

  Future<void> delete({required String ownerPhone, required String bookId});
}

/// What one [IdeabooksRemote.pull] found.
class IdeabooksPull {
  const IdeabooksPull({
    this.books = const <Ideabook>[],
    this.migrated = const <String, String>{},
    this.mayMint = false,
    this.stamps = const <String, String>{},
  });

  /// Books to merge, whole.
  final List<Ideabook> books;

  /// A Firestore-era id this device holds → the id of the server's migrated copy of that book.
  final Map<String, String> migrated;

  /// Whether a Firestore-era id with no entry in [migrated] may be given a new id of the API's:
  /// only once the server has said, for every book it holds, which old id it was migrated
  /// from. A server that does not say would leave a book it migrated to be minted a second id
  /// here — the same book twice on the shelf.
  final bool mayMint;

  /// Every book the server holds → its `updatedAt` there, where the mirror says (N1's heads).
  /// What a book re-keyed to its migrated copy is compared with, to know whether this copy
  /// holds an edit the server has not seen.
  final Map<String, String> stamps;
}

/// The server holds a book under this id for another account (N3's 404).
class IdeabookIdTaken implements Exception {
  const IdeabookIdTaken(this.bookId);
  final String bookId;
  @override
  String toString() => 'IdeabookIdTaken($bookId)';
}
