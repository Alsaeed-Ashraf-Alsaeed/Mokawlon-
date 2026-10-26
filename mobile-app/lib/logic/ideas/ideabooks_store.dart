// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/models/idea_model.dart';
import '../../data/web_services/users_firestore/ideabooks_firestore.dart';

/// The دفاتر أفكار on this device.
///
/// Local-first, exactly like [SavedIdStore], and for three reasons that all
/// apply more strongly here than they do to a shortlist:
///
///  * [isSaved] is **synchronous**, because every tile in the gallery decides
///    whether to draw a filled bookmark while the grid is scrolling past. An
///    async check per tile would cost a read each and flicker on every rebuild.
///  * It works for guests. Collecting pictures is the first thing somebody does
///    on this kind of app and the last thing they should need an account for —
///    the whole feature would be gated behind sign-in otherwise, which is
///    backwards: the book is what gives them a reason to sign in.
///  * It works offline, and a save that has not reached Firestore is still a
///    save.
///
/// A singleton rather than a cubit, again for the same reason: the gallery,
/// the photo viewer, the contractor profile and the request sheet all consult
/// it, and some of them from widgets with no provider in scope.
class IdeabooksStore extends ChangeNotifier {
  IdeabooksStore({IdeabooksFirestore? remote})
      : _remote = remote ?? IdeabooksFirestore();

  static const String _prefsKey = 'ideabooks';

  /// See [BlockedUsers.syncInterval]. The merge here keeps the newer edit, so
  /// a sync inside the window can still matter — but not every launch.
  static const Duration syncInterval = Duration(hours: 24);

  final IdeabooksFirestore _remote;

  /// Whose shelf is in memory: a phone, or `''` for the device's guest shelf.
  /// Keyed per account, as [BlockedUsers] is: a book is a plan for somebody's
  /// own home, and the next person to sign in on the handset must not open it.
  String _owner = '';
  String get _key => _owner.isEmpty ? _prefsKey : '$_prefsKey|$_owner';
  String get _syncedAtKey => '$_key|syncedAt';

  bool get _syncedRecently {
    final int? at = _prefs?.getInt(_syncedAtKey);
    return at != null &&
        DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(at)) <
            syncInterval;
  }

  final List<Ideabook> _books = <Ideabook>[];

  /// Every photo id saved in any book, so [isSaved] is a set lookup rather than
  /// a walk over every item of every book on every tile that scrolls past.
  final Set<String> _savedIds = <String>{};

  SharedPreferences? _prefs;

  static final Random _random = Random();

  /// Newest book first.
  List<Ideabook> get books => List<Ideabook>.unmodifiable(_books);

  bool get isEmpty => _books.isEmpty;

  int get bookCount => _books.length;

  /// How many photos are saved across every book. Drives the badge on the
  /// profile row.
  int get photoCount => _savedIds.length;

  bool get isFull => _books.length >= kMaxIdeabooks;

  /// Whether this photo sits in any book. Null-tolerant so a tile can pass a
  /// model field straight in.
  bool isSaved(String? photoId) =>
      photoId != null && _savedIds.contains(photoId);

  /// Which books hold this photo — what puts the ticks on the save sheet.
  List<Ideabook> booksContaining(String photoId) =>
      _books.where((Ideabook book) => book.contains(photoId)).toList();

  Ideabook? bookById(String id) {
    for (final Ideabook book in _books) {
      if (book.id == id) return book;
    }
    return null;
  }

  /// Loads from disk. Never throws: a device that cannot read its own
  /// preferences must still launch, and the cost is an empty shelf until next
  /// time.
  Future<void> load({String owner = ''}) async {
    try {
      _owner = owner;
      _prefs = await SharedPreferences.getInstance();
      // An account with no scoped shelf yet inherits the device's unscoped
      // one once — see [BlockedUsers.load].
      final List<String> raw = _prefs?.getStringList(_key) ??
          (_owner.isEmpty ? null : _prefs?.getStringList(_prefsKey)) ??
          const <String>[];
      _books.clear();
      for (final String encoded in raw) {
        final Ideabook? book = Ideabook.decode(encoded);
        if (book != null) _books.add(book);
      }
      _reindex();
    } catch (e, s) {
      debugPrint('IdeabooksStore.load failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Merges the server's copy in once the app knows who the user is.
  ///
  /// A union by book id, and within a matching pair the **newer `updatedAt`
  /// wins**. That differs from [SavedIdStore], which unions sets and can never
  /// remove anything: a book is edited, not just added to, so "keep whatever we
  /// have locally" would mean a rename or a removal made on the phone in your
  /// pocket is undone every time the tablet syncs. Comparing timestamps costs
  /// nothing and makes the last edit the one that survives.
  ///
  /// A book present only locally is kept — it has not been mirrored yet, and
  /// discarding it would lose work.
  Future<void> syncFromServer(String ownerPhone, {bool force = false}) async {
    if (ownerPhone.isEmpty) return;
    if (!force && _syncedRecently) return;
    try {
      final List<Ideabook> remote = await _remote.fetchAll(ownerPhone);
      await _prefs?.setInt(
          _syncedAtKey, DateTime.now().millisecondsSinceEpoch);
      if (remote.isEmpty) return;

      bool changed = false;
      for (final Ideabook theirs in remote) {
        final int index =
            _books.indexWhere((Ideabook mine) => mine.id == theirs.id);
        if (index < 0) {
          _books.add(theirs);
          changed = true;
          continue;
        }
        if (Ideabook.timeOf(theirs.updatedAt).isAfter(Ideabook.timeOf(_books[index].updatedAt))) {
          _books[index] = theirs;
          changed = true;
        }
      }

      if (!changed) return;
      _sort();
      _reindex();
      await _persist();
      notifyListeners();
    } catch (e, s) {
      debugPrint('IdeabooksStore.syncFromServer failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Creates a book and returns it, or `null` when the shelf is full.
  Future<Ideabook?> createBook(
    String title, {
    required String ownerPhone,
  }) async {
    if (isFull) return null;

    final String now = DateTime.now().toString();
    final Ideabook book = Ideabook(
      id: _newId(),
      title: Ideabook.cleanTitle(title),
      createdAt: now,
      updatedAt: now,
    );
    _books.insert(0, book);

    await _commit(book, ownerPhone: ownerPhone);
    return book;
  }

  Future<void> renameBook(
    String bookId,
    String title, {
    required String ownerPhone,
  }) async {
    final Ideabook? book = bookById(bookId);
    if (book == null) return;
    final String next = Ideabook.cleanTitle(title);
    if (next == book.title) return;
    book.title = next;
    await _commit(book, ownerPhone: ownerPhone);
  }

  Future<void> deleteBook(
    String bookId, {
    required String ownerPhone,
  }) async {
    final int index = _books.indexWhere((Ideabook book) => book.id == bookId);
    if (index < 0) return;
    _books.removeAt(index);

    _reindex();
    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    try {
      await _remote.delete(ownerPhone: ownerPhone, bookId: bookId);
    } catch (e, s) {
      debugPrint('IdeabooksStore.deleteBook mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Puts [photo] in [bookId]. Returns `false` when the book is full, which the
  /// caller turns into a sentence rather than a silent no-op.
  Future<bool> save(
    IdeaPhoto photo,
    String bookId, {
    required String ownerPhone,
  }) async {
    final Ideabook? book = bookById(bookId);
    if (book == null) return false;
    if (book.contains(photo.id)) return true;
    if (book.isFull) return false;

    // Newest first, so the cover is the last thing saved and the book reads
    // like a feed of what you have just been looking at.
    book.items.insert(
      0,
      IdeaItem(photo: photo, savedAt: DateTime.now().toString()),
    );
    await _commit(book, ownerPhone: ownerPhone);
    return true;
  }

  Future<void> remove(
    String photoId,
    String bookId, {
    required String ownerPhone,
  }) async {
    final Ideabook? book = bookById(bookId);
    if (book == null) return;
    final int before = book.items.length;
    book.items.removeWhere((IdeaItem item) => item.id == photoId);
    if (book.items.length == before) return;
    await _commit(book, ownerPhone: ownerPhone);
  }

  /// Removes a photo from every book it is in — what the filled bookmark on a
  /// gallery tile does when tapped a second time.
  Future<void> removeEverywhere(
    String photoId, {
    required String ownerPhone,
  }) async {
    for (final Ideabook book in booksContaining(photoId)) {
      await remove(photoId, book.id, ownerPhone: ownerPhone);
    }
  }

  Future<void> setNote(
    String photoId,
    String bookId,
    String note, {
    required String ownerPhone,
  }) async {
    final Ideabook? book = bookById(bookId);
    final IdeaItem? item = book?.itemFor(photoId);
    if (book == null || item == null) return;
    final String next = Ideabook.cleanNote(note);
    if (next == item.note) return;
    item.note = next;
    await _commit(book, ownerPhone: ownerPhone);
  }

  /// Drops the in-memory shelf on sign-out.
  ///
  /// The persisted copy stays, for the same reason [SavedIdStore] keeps its
  /// own: these books belong to this *device*, cover guests, and clearing them
  /// would mean signing out silently destroys work the server may never have
  /// seen.
  void clearInMemory() {
    _books.clear();
    _savedIds.clear();
    notifyListeners();
  }

  /// Persists, announces, then mirrors. In that order, always: the bookmark
  /// fills immediately and the save survives a failed mirror.
  Future<void> _commit(Ideabook book, {required String ownerPhone}) async {
    book.updatedAt = DateTime.now().toString();
    _sort();
    _reindex();
    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    try {
      await _remote.save(ownerPhone: ownerPhone, book: book);
    } catch (e, s) {
      debugPrint('IdeabooksStore mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Most recently touched first — a book you just saved into should be the one
  /// at the top of the save sheet next time.
  void _sort() {
    _books.sort((Ideabook a, Ideabook b) => Ideabook.timeOf(b.updatedAt).compareTo(Ideabook.timeOf(a.updatedAt)));
  }


  void _reindex() {
    _savedIds
      ..clear()
      ..addAll(_books.expand(
          (Ideabook book) => book.items.map((IdeaItem item) => item.id)));
  }

  Future<void> _persist() async {
    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setStringList(
        _key,
        _books.map((Ideabook book) => book.encode()).toList(),
      );
    } catch (e, s) {
      debugPrint('IdeabooksStore._persist failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Generated on the device, not by Firestore, so a book created offline or by
  /// a guest keeps one identity for its whole life. Time-ordered prefix plus
  /// randomness: the prefix makes ids sort roughly by age when read raw, the
  /// suffix is what stops two devices colliding.
  String _newId() =>
      '${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}'
      '${_random.nextInt(1 << 20).toRadixString(36)}';
}

/// The books on this device.
final IdeabooksStore ideabooksStore = IdeabooksStore();

/// Addressed the way every other device-local store in this app is.
abstract class Ideabooks {
  static IdeabooksStore get instance => ideabooksStore;
}
