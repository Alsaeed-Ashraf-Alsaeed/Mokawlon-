// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/api/api_config.dart';
import '../../data/api/ideabooks_api.dart';
import '../../data/api/ideabooks_remote.dart';
import '../../data/api/saved_remote.dart';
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
  IdeabooksStore({IdeabooksRemote? remote}) : _injectedRemote = remote;

  static const String _prefsKey = 'ideabooks';

  /// See [BlockedUsers.syncInterval]. The merge here keeps the newer edit, so
  /// a sync inside the window can still matter — but not every launch.
  static const Duration syncInterval = Duration(hours: 24);

  final IdeabooksRemote? _injectedRemote;
  IdeabooksRemote? _chosenRemote;

  /// The clock a book's and an item's stamps are read from. A test holds it, or steps it in
  /// fractions of a millisecond, which a real tap never does but a test's run does.
  @visibleForTesting
  static DateTime Function() clock = DateTime.now;

  /// Where the shelf is mirrored, chosen on first use: the API's N1–N4 on an API build,
  /// Firestore's per-user collection otherwise. Lazily, so building a store needs neither a
  /// client nor Firebase.
  IdeabooksRemote get _remote => _chosenRemote ??=
      _injectedRemote ?? (ApiConfig.enabled ? IdeabooksApi.fromEnvironment() : IdeabooksFirestore());

  /// What this build chose, for the two build tests (`test/api_build/store_choices.dart` and
  /// `test/firestore_build_choices_test.dart`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'remote': _remote};

  /// Moves on every change of whose shelf is in memory ([load], [clearInMemory]). A sync that
  /// started on one shelf and answers on another is dropped: the server's books are one
  /// account's, and the phone alone cannot tell — an account signed out and back in is the same
  /// phone on a shelf loaded since.
  int _generation = 0;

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
    _generation++;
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
  ///
  /// On an API build a book can still be held here under the id it had on
  /// Firestore. The ETL migrated each such book under a new id; this is where
  /// it takes that id (`IdeabooksPull.migrated`), so the shelf does not show the
  /// same book twice. One the server never had (a guest's) is minted an id of
  /// the API's, once, and only when the server has said which old id every one
  /// of its books came from (`IdeabooksPull.mayMint`). Until then nothing about
  /// such a book is sent (`IdeabooksApi.save`).
  ///
  /// Then every book holding an edit the API's mirror has not taken
  /// ([Ideabook.pending]) is sent — inside the sync window too, where nothing is
  /// pulled: an edit whose N3 failed would otherwise wait for the book's next
  /// edit, and a book minted or re-keyed here for one that may never come.
  Future<void> syncFromServer(String ownerPhone, {bool force = false}) async {
    if (ownerPhone.isEmpty) return;
    final int generation = _generation;
    if (force || !_syncedRecently) {
      await _pull(ownerPhone, generation);
      if (generation != _generation) return;
    }
    for (final Ideabook book in List<Ideabook>.of(_books)) {
      if (!book.pending || !isApiId(book.id) || !_books.contains(book)) continue;
      await _send(book, ownerPhone);
      if (generation != _generation) return;
    }
  }

  Future<void> _pull(String ownerPhone, int generation) async {
    try {
      final IdeabooksPull pull = await _remote.pull(
          ownerPhone, <String, String>{for (final Ideabook b in _books) b.id: b.updatedAt});
      if (generation != _generation) return;
      await _prefs?.setInt(
          _syncedAtKey, DateTime.now().millisecondsSinceEpoch);

      bool changed = false;
      // Looked up again here, not where the pull began: a book may have been
      // renamed, deleted or re-keyed by an edit or another sync since.
      pull.migrated.forEach((String old, String id) {
        final int index = _books.indexWhere((Ideabook b) => b.id == old);
        if (index < 0) return;
        final int there = _books.indexWhere((Ideabook b) => b.id == id);
        final Ideabook mine = _books[index];
        // Edited here after the copy the server holds: that edit is still to be sent.
        if (Ideabook.timeOf(mine.updatedAt).isAfter(Ideabook.timeOf(pull.stamps[id] ?? ''))) mine.pending = true;
        if (there < 0) {
          _books[index] = mine.copyWith(id: id);
        } else {
          // Its migrated copy is already here: one book, the newer of the two.
          if (Ideabook.timeOf(mine.updatedAt).isAfter(Ideabook.timeOf(_books[there].updatedAt))) {
            _books[there] = mine.copyWith(id: id);
          }
          _books.removeAt(index);
        }
        changed = true;
      });
      if (_remote.keysAreApiIds && pull.mayMint) {
        for (int i = 0; i < _books.length; i++) {
          if (isApiId(_books[i].id)) continue;
          // The server never had it (or it would have been migrated): it is all still to send.
          _books[i] = _books[i].copyWith(id: mintApiId())..pending = true;
          changed = true;
        }
      }
      for (final Ideabook theirs in pull.books) {
        final int index =
            _books.indexWhere((Ideabook mine) => mine.id == theirs.id);
        if (index < 0) {
          _books.add(theirs);
          changed = true;
          continue;
        }
        if (Ideabook.timeOf(theirs.updatedAt).isAfter(Ideabook.timeOf(_books[index].updatedAt))) {
          // The API does not serve when a book was made; this device's copy knows.
          _books[index] = theirs.createdAt.isEmpty ? theirs.copyWith(createdAt: _books[index].createdAt) : theirs;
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

  /// Creates a book and returns it, or `null` when the shelf is full. With
  /// [photo] the book is made holding it: «أنشئ واحفظ» is one write to the
  /// mirror, as the site's sheet makes it, where a book made and then saved
  /// into was two — two N3s on the API build, two `set()`s on Firestore.
  Future<Ideabook?> createBook(
    String title, {
    required String ownerPhone,
    IdeaPhoto? photo,
  }) async {
    if (isFull) return null;

    final String now = clock().toString();
    final Ideabook book = Ideabook(
      id: _remote.keysAreApiIds ? mintApiId() : _newId(),
      title: Ideabook.cleanTitle(title),
      createdAt: now,
      updatedAt: now,
      items: photo == null ? null : <IdeaItem>[IdeaItem(photo: photo, savedAt: now)],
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
      IdeaItem(photo: photo, savedAt: clock().toString()),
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
    _generation++;
    _books.clear();
    _savedIds.clear();
    notifyListeners();
  }

  /// Persists, announces, then mirrors. In that order, always: the bookmark
  /// fills immediately and the save survives a failed mirror — on the API
  /// build marked [Ideabook.pending], and sent again at the next sync.
  Future<void> _commit(Ideabook book, {required String ownerPhone}) async {
    book.updatedAt = _stampAfter(_newestStamp(book));
    if (_remote.keysAreApiIds) book.pending = true;
    _sort();
    _reindex();
    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    await _send(book, ownerPhone);
  }

  /// The stamp an edit to [book] must follow: the book's own, or the shelf's newest if that is
  /// later. An edit is the shelf's most recent touch, so it is stamped after every book's — or a
  /// book made under a millisecond before keeps the top of the sheet, its own stamp having been
  /// floored a millisecond ahead of the clock (the site lane's push gate, red once on a fast run).
  String _newestStamp(Ideabook book) {
    String newest = book.updatedAt;
    for (final Ideabook other in _books) {
      if (Ideabook.timeOf(other.updatedAt).isAfter(Ideabook.timeOf(newest))) newest = other.updatedAt;
    }
    return newest;
  }

  /// An edit's stamp: now, or a millisecond after [previous] ([_newestStamp]), whichever is
  /// later. A book can carry the SERVER's stamp ([_mirror]), and a phone whose clock
  /// is behind the server's would otherwise stamp the next edit earlier than the one
  /// before it — and a sync, reading the server's copy of that earlier edit as the
  /// newer, would put it back over this one.
  static String _stampAfter(String previous) {
    final DateTime now = clock();
    final DateTime floor = Ideabook.timeOf(previous).add(const Duration(milliseconds: 1));
    return (now.isAfter(floor) ? now : floor.toLocal()).toString();
  }

  Future<void> _send(Ideabook book, String ownerPhone) async {
    try {
      await _mirror(book, ownerPhone);
    } on IdeabookIdTaken {
      // Another account holds this id on the server: a guest shelf two accounts
      // on this handset each inherited (see [load]). This account's copy takes
      // an id of its own, once, kept here before it is sent.
      final int index = _books.indexOf(book);
      if (index < 0) return;
      final Ideabook moved = book.copyWith(id: mintApiId());
      _books[index] = moved;
      await _persist();
      notifyListeners();
      try {
        await _mirror(moved, ownerPhone);
      } catch (e, s) {
        debugPrint('IdeabooksStore mirror failed: $e');
        debugPrintStack(stackTrace: s);
      }
    } catch (e, s) {
      debugPrint('IdeabooksStore mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Sends [book]; where the server stamps it, this copy takes that stamp, so the
  /// next sync does not read the server's copy of this very edit as newer and
  /// fetch it back. Not when the book was edited again meanwhile: that edit is
  /// the newer, and its own mirror is on its way.
  /// Taken means the server answered with its stamp: the edit is no longer
  /// pending. A null answer took nothing (Firestore's mirror, which keeps no mark,
  /// or a book the API's would not send), so a pending book stays pending.
  Future<void> _mirror(Ideabook book, String ownerPhone) async {
    final String sent = book.updatedAt;
    final String? stamped = await _remote.save(ownerPhone: ownerPhone, book: book);
    if (stamped == null || book.updatedAt != sent || !_books.contains(book)) return;
    book.updatedAt = stamped;
    book.pending = false;
    await _persist();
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
