// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/idea_model.dart';
import '../models/json_parsing.dart';
import 'api_client.dart';
import 'ideabooks_remote.dart';
import 'saved_remote.dart';
import 'secure_token_store.dart';

/// The دفاتر أفكار over the API (N1–N4): the caller's own shelf, read and written under the
/// bearer, so the phone the Firestore mirror addresses by is not sent.
///
/// A sync is N1, the shelf's heads (≤ 20), then N2 for each book that is new here or newer than
/// this device's copy — on a launch with nothing changed, one request. N3 creates or replaces a
/// book under the id it is sent, which is why a book's id is minted on the device; N4 deletes it.
///
/// The ETL carried every Firestore book over under a NEW id and kept the old one as its
/// `legacy_key`; N1 names it (`legacyKey`), and that is how a book this device still holds under
/// its Firestore-era id is matched to its migrated copy instead of being sent as a second book.
class IdeabooksApi implements IdeabooksRemote {
  IdeabooksApi(this._client);

  factory IdeabooksApi.fromEnvironment() =>
      IdeabooksApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  @override
  bool get keysAreApiIds => true;

  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async {
    final Map<String, dynamic> json = await _client.getJson('/me/ideabooks', auth: true);
    final List<Map<String, dynamic>> heads = (json['items'] is List ? json['items'] as List : const <dynamic>[])
        .whereType<Map<dynamic, dynamic>>()
        .map((Map<dynamic, dynamic> h) => Map<String, dynamic>.from(h))
        .where((Map<String, dynamic> h) => isApiId(asString(h['id'])))
        .toList();

    final Map<String, String> migrated = <String, String>{};
    final Map<String, String> migratedFrom = <String, String>{};
    for (final Map<String, dynamic> head in heads) {
      final String legacy = asString(head['legacyKey']);
      if (legacy.isEmpty || !mine.containsKey(legacy)) continue;
      migrated[legacy] = asString(head['id']);
      migratedFrom[asString(head['id'])] = legacy;
    }
    // Every head must SAY whether it was migrated (null when it was not): a server that leaves the
    // field out cannot be told from one whose books were all made on the API.
    final bool mayMint = heads.every((Map<String, dynamic> h) => h.containsKey('legacyKey'));

    final List<Ideabook> books = <Ideabook>[];
    for (final Map<String, dynamic> head in heads) {
      final String id = asString(head['id']);
      final String? ours = mine[id] ?? mine[migratedFrom[id]];
      if (ours != null && !Ideabook.timeOf(asString(head['updatedAt'])).isAfter(Ideabook.timeOf(ours))) continue;
      try {
        final Ideabook? book = ideabookFromApi(await _client.getJson('/me/ideabooks/$id', auth: true));
        if (book != null) books.add(book);
      } on ApiException catch (e) {
        // Deleted between N1 and N2, on another device: there is nothing to merge.
        if (e.status != 404) rethrow;
      }
    }
    return IdeabooksPull(books: books, migrated: migrated, mayMint: mayMint, stamps: <String, String>{
      for (final Map<String, dynamic> head in heads) asString(head['id']): asString(head['updatedAt']),
    });
  }

  /// N3. A book still under a Firestore-era id is not sent (`IdeabooksRemote.keysAreApiIds`), nor
  /// one holding a picture N3 would refuse, nor one over its 60 photographs (a book written before
  /// the cap): sent without them, the server's copy would lack them, and that copy is what a new
  /// phone restores, and what replaces this one once the book is edited on another device. What
  /// is not sent costs no request, though it stays pending; a book N3 refused would cost one at
  /// every launch, which is why everything else its schema refuses is cut or left out here. Its
  /// 422 for a shelf filled on another device still does, until a book there is deleted.
  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async {
    if (!isApiId(book.id)) return null;
    final List<Map<String, dynamic>?> drafts = book.items.map(ideabookDraftOf).toList();
    if (drafts.contains(null)) return null;
    // N3 refuses a draft holding one picture twice (409 duplicate_photo, its key the picture's
    // address) for the whole book. A Firestore-era book can hold one twice — the ETL found such
    // books and dropped the repeat — so the first, the newer save, is sent.
    final Set<String> seen = <String>{};
    drafts.retainWhere((Map<String, dynamic>? d) => seen.add(d!['imageUrl'] as String));
    if (drafts.length > kMaxIdeabookItems) return null;
    final Map<String, dynamic> body = <String, dynamic>{'title': _titleOf(book.title), 'items': drafts};
    // A photograph saved here whose maker deleted its portfolio row before this book was sent:
    // N3 links a new photograph to no row that is gone (409 unknown_subject, for the whole book),
    // so the book could never be sent again. The refusal names the link (W-4e: the first the
    // database refused, as it was sent), and the book is sent again without it, on the photographs
    // that carry it — the others keep theirs. A kept photograph keeps its own either way (0336), and
    // the copied name, picture and place still go. Each retry leaves out a link that was there, so
    // it ends; the count is a second bound.
    for (int retries = 0;; retries++) {
      try {
        return await _put(book.id, body);
      } on ApiException catch (e) {
        if (e.status != 409 || e.reason != 'unknown_subject' || retries == drafts.length * 2) rethrow;
        if (!_unlink(drafts, e.extra)) rethrow;
      }
    }
  }

  Future<String?> _put(String id, Map<String, dynamic> body) async {
    try {
      final Map<String, dynamic> json = await _client.sendJson('PUT', '/me/ideabooks/$id', body, auth: true);
      final String stamped = asString(json['updatedAt']);
      return stamped.isEmpty ? null : stamped;
    } on ApiException catch (e) {
      if (e.status == 404) throw IdeabookIdTaken(id);
      rethrow;
    }
  }

  /// N4, which answers 404 for a book already gone — the same end.
  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {
    if (!isApiId(bookId)) return;
    try {
      await _client.delete('/me/ideabooks/$bookId', auth: true);
    } on ApiException catch (e) {
      if (e.status != 404) rethrow;
    }
  }
}

/// One saved photograph as N3 takes it, or null for one it cannot: its picture is not an
/// `https://` address of at most 800 characters, which N3 refuses for the whole book.
///   imageUrl, title as they are · note ← the saver's own note (≤ 200), photoNote ← the
///   photograph's own (≤ 2000) — the column names say which · contractorName, contractorLocation
///   and contractorVerified as they are · contractorImageUrl only an address N3 takes · trades
///   ≤ 20 · portfolioId the photograph's row when the API served it, and then no contractorId: N3
///   takes the maker from that row (W-4d) · contractorId otherwise, where a book's copy named one.
/// To N3 a null KEEPS what a kept photograph has (0336) and '' clears it. The saver's note is the
/// one text a person here can clear, so it is sent as it is, '' included. The rest is the
/// photograph's copy, which nobody here edits: an empty one is a value this device never had (a
/// copy written before the field existed), not one cleared, so it goes as null — kept where the
/// server has it, '' on a new photograph, which is what N3 stores for a null. Each text is cut to
/// its column's length, by code points as Postgres counts, which the ETL cut to as well, so a
/// long Firestore-era title does not make the whole book a 400.
Map<String, dynamic>? ideabookDraftOf(IdeaItem item) {
  final IdeaPhoto p = item.photo;
  if (!_isPicture(p.imageUrl)) return null;
  final bool fromRow = isApiId(p.portfolioId);
  return <String, dynamic>{
    'imageUrl': p.imageUrl,
    'title': _known(p.title, 120),
    'note': _cut(item.note, 200),
    'photoNote': _known(p.note, 2000),
    'contractorId': !fromRow && isApiId(p.contractorId) ? p.contractorId : null,
    'contractorName': _known(p.contractorName, 120),
    'contractorImageUrl': _isPicture(p.contractorImageUrl) ? p.contractorImageUrl : null,
    'contractorLocation': _known(p.contractorLocation, 60),
    'contractorVerified': p.contractorVerified,
    'trades': p.trades.isEmpty ? null : p.trades.map((String t) => _cut(t, 80)).where((String t) => t.isNotEmpty).take(20).toList(),
    'portfolioId': fromRow ? p.portfolioId : null,
  };
}

/// Leaves out of [drafts] the link a 409 named as gone — a portfolio row (`portfolioId`) or an
/// account (`contractorId`) — on every photograph that carries it, and says whether any did. A
/// refusal naming nothing these drafts carry is not answered by leaving out links blind.
bool _unlink(List<Map<String, dynamic>?> drafts, Map<String, dynamic> refusal) {
  bool unlinked = false;
  for (final String link in const <String>['portfolioId', 'contractorId']) {
    final Object? gone = refusal[link];
    if (gone is! String) continue;
    for (final Map<String, dynamic>? draft in drafts) {
      if (draft![link] != gone) continue;
      draft[link] = null;
      unlinked = true;
    }
  }
  return unlinked;
}

/// An address N3 takes for a picture: `https://` and something after it, at most 800 characters
/// as it counts them.
bool _isPicture(String url) {
  final int length = url.runes.length;
  return url.startsWith('https://') && length > 'https://'.length && length <= 800;
}

/// The book's title as N3 takes it, 1–60 characters. A title here is cleaned to that when it is
/// typed (`Ideabook.cleanTitle`); one written before, or by hand, is cut, and an empty one is the
/// title an untouched field gets.
String _titleOf(String title) => title.trim().isEmpty ? Ideabook.defaultTitle : _cut(title, kMaxIdeabookTitleLength);

/// A copied text, cut; null where this device never had one (see [ideabookDraftOf]).
String? _known(String s, int max) => s.trim().isEmpty ? null : _cut(s, max);

/// Cut to [max] characters as Postgres counts them — code points, so a pair of UTF-16 units (an
/// emoji) is one, and is never split in half.
String _cut(String s, int max) => s.runes.length <= max ? s : String.fromCharCodes(s.runes.take(max));

/// An N2 (or N3) answer → the book, or null without an id.
///   photos in `ordinal` order, which is the book's own (newest save first) · photoNote → the
///   photograph's note, note → the saver's · contractorId → the address C2 resolves
///   (`IdeaPhoto.contractorAddress`) · portfolioId kept, so a book saved again names its row ·
///   savedAt as served. No phone: the API does not publish one, so a book's copy carries ''.
/// `createdAt` is not served; the store keeps its own copy's.
Ideabook? ideabookFromApi(Map<String, dynamic> json) {
  final String id = asString(json['id']);
  if (!isApiId(id)) return null;
  final List<Map<dynamic, dynamic>> photos =
      (json['photos'] is List ? json['photos'] as List : const <dynamic>[]).whereType<Map<dynamic, dynamic>>().toList()
        ..sort((Map<dynamic, dynamic> a, Map<dynamic, dynamic> b) =>
            asNum(a['ordinal']).compareTo(asNum(b['ordinal'])));
  return Ideabook(
    id: id,
    title: asString(json['title']),
    createdAt: '',
    updatedAt: asString(json['updatedAt']),
    items: photos
        .map((Map<dynamic, dynamic> p) => IdeaItem(
              photo: IdeaPhoto(
                imageUrl: asString(p['imageUrl']),
                title: asString(p['title']),
                note: asString(p['photoNote']),
                contractorPhone: '',
                contractorName: asString(p['contractorName']),
                contractorImageUrl: asString(p['contractorImageUrl']),
                contractorLocation: asString(p['contractorLocation']),
                contractorVerified: p['contractorVerified'] == true,
                trades: asList(p['trades']).map(asString).where((String t) => t.trim().isNotEmpty).toList(),
                portfolioId: asString(p['portfolioId']),
                contractorId: asString(p['contractorId']),
              ),
              note: asString(p['note']),
              savedAt: asString(p['savedAt']),
            ))
        .where((IdeaItem item) => item.photo.imageUrl.isNotEmpty)
        .toList(),
  );
}
