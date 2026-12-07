// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import '../../data.dart';
import '../arabic_text.dart';
import '../text_cut.dart';
import 'company_model.dart';
import 'json_parsing.dart';
import 'project.dart';

/// How many photos one دفتر أفكار may hold.
///
/// The items are stored *inside* the book document rather than as a
/// subcollection, so opening a book costs exactly one read no matter how full
/// it is — the same trade the rest of this app made on Firestore, where reads
/// were the thing being defended.
///
/// The cap is what makes that safe. A full book at this size is roughly 30 KB
/// of JSON, sized against Firestore's 1 MB document ceiling, and N3 refuses a
/// book over it (`maxItems: 60`, social-routes.ts).
const int kMaxIdeabookItems = 60;

/// How many books one account may keep.
///
/// Not a licensing limit — it bounds the cold-launch read in
/// [IdeabooksStore.syncFromServer], which pulls every book at once.
const int kMaxIdeabooks = 20;

/// Longest book title, and longest note a user may attach to a saved photo.
const int kMaxIdeabookTitleLength = 60;
const int kMaxIdeaNoteLength = 200;

/// How many photos from a book are carried into a project request as
/// references.
///
/// Matches `kMaxRequestImages`: the request gallery lays out six, and the
/// rules enforce six. A book of forty is a mood board; a request needs the
/// handful the customer actually means.
const int kMaxIdeaReferenceImages = 6;

/// One photograph of finished work, lifted out of a contractor's portfolio and
/// carrying enough of that contractor with it to stand alone in a feed.
///
/// Contractors have always been able to publish past projects — `projects` on
/// [UserModel], written by the "أعمالي و مشاريعي السابقة" sheet — and until now
/// those photos were reachable only by opening that one contractor's profile.
/// A customer who does not yet know *which* contractor they want, which is
/// every customer at the start, never saw any of them.
///
/// This is the same data, addressed the other way round: photo first,
/// contractor attached. It is a **projection**, never a stored document. The
/// portfolio entry on the user document stays the single source of truth, so a
/// contractor editing or deleting a project does not leave a stale copy
/// somewhere else — except inside a saved [IdeaItem], which is deliberate and
/// documented there.
class IdeaPhoto {
  const IdeaPhoto({
    required this.imageUrl,
    required this.title,
    required this.note,
    required this.contractorPhone,
    required this.contractorName,
    required this.contractorImageUrl,
    required this.contractorLocation,
    this.contractorVerified = false,
    this.trades = const <String>[],
    this.date = '',
    this.contractorSlug = '',
    this.portfolioId = '',
    this.contractorId = '',
    this.album = const <String>[],
  });

  /// Full-size download URL, so `RemoteImage` can walk the resolution ladder
  /// down to a thumbnail for the grid and only pay for the full photo in the
  /// viewer. See `lib/data/images/image_variants.dart`.
  final String imageUrl;

  /// What the contractor called the project.
  final String title;

  /// The contractor's own description of the work.
  final String note;

  final String contractorPhone;
  final String contractorName;
  final String contractorImageUrl;
  final String contractorLocation;

  /// Drawn as a badge on the tile. Copied at projection time rather than
  /// re-read, for the same reason the name is.
  final bool contractorVerified;

  /// The trades the contractor offers, which is the only categorisation a
  /// portfolio photo has — a `ProjectModel` carries no trade of its own.
  ///
  /// Approximate on purpose, and the gallery says so by filtering on it rather
  /// than claiming it: a مقاول عام who also does تشطيبات shows up under both,
  /// which is right, because both are things he will quote for.
  final List<String> trades;

  /// When the project was published. Used only for ordering inside one
  /// contractor's contribution to the feed.
  final String date;

  /// The contractor's address on the API (C2), carried by a photograph the API
  /// served — which carries no phone. '' on a photograph saved from a
  /// Firestore projection, whose address is [contractorPhone].
  final String contractorSlug;

  /// The photograph's own row on the API (C7's `id`); '' on a photograph saved
  /// from a Firestore projection, where a photograph had no document of its
  /// own. Not [id]: that is what a saved copy is keyed by.
  final String portfolioId;

  /// The contractor's account on the API, which a book's copy carries (N2's
  /// `contractorId`) where C7's photograph carries the slug instead. '' on a
  /// photograph saved from a Firestore projection, and on a book's photograph
  /// whose contractor is gone.
  final String contractorId;

  /// Every picture of the project in order, the cover first, where the reader that made this
  /// photograph carried them (C2's `photos`, PORTFOLIO-GALLERY); empty where it did not — the
  /// ideas grid reads none, and the page asks C8 for them (`readIdeaAlbum`). Never saved into a
  /// book: a book keeps the one picture.
  final List<String> album;

  /// What the profile is opened by: the slug where C7 served this photograph,
  /// else the account a book's copy names, else the phone — the address each
  /// store answers to (`contractors_reads.dart`, item 4; C2 resolves a slug or
  /// an account id).
  String get contractorAddress {
    for (final String address in <String>[contractorSlug, contractorId, contractorPhone]) {
      if (address.trim().isNotEmpty) return address.trim();
    }
    return '';
  }

  /// Stable identity for one photo, across sessions and devices.
  ///
  /// Keyed on the stored object rather than on the contractor and a timestamp:
  /// `Storage.uploadImage` minted a unique object id per upload, so the object
  /// name *is* the photo's identity, and two projects published in the same
  /// millisecond — which a double-tap can produce — do not collide.
  ///
  /// Photos whose URL is not a Firebase download URL — every photograph on the
  /// API's own store (`/public/images/…`), and whatever a test or a hand-edited
  /// document produces — fall back to a hash, which is stable for the same
  /// reason a URL is.
  String get id => idFor(imageUrl);

  static String idFor(String imageUrl) {
    final String object = _objectNameOf(imageUrl);
    if (object.isNotEmpty) return object;
    // Not a cryptographic hash and does not need to be: it only has to be
    // deterministic, so the same photo saved twice is recognised as one item.
    return 'u${imageUrl.hashCode.toUnsignedString()}';
  }

  /// The last path segment of a Firebase Storage download URL, percent-decoded,
  /// or the empty string when [url] is not one.
  static String _objectNameOf(String url) {
    final int nameStart = url.indexOf('/o/');
    if (nameStart < 0) return '';
    final int from = nameStart + '/o/'.length;
    final int query = url.indexOf('?', from);
    final String encoded = url.substring(from, query < 0 ? url.length : query);
    if (encoded.isEmpty) return '';
    final int separator = encoded.toLowerCase().lastIndexOf('%2f');
    final String tail =
        separator < 0 ? encoded : encoded.substring(separator + 3);
    // This was a Firestore document id, which may not contain '/', and it is
    // used as a map key rather than a path, so anything left over is dropped.
    return tail.replaceAll('/', '');
  }

  /// Whether this photo matches a free-text query.
  ///
  /// Folded through [normalizeArabic] on both sides, like every other search in
  /// this app: without it "تشطيبات" typed as "تشطيبت" finds nothing, and a
  /// gallery you cannot search is a gallery you scroll until you give up.
  bool matchesQuery(String query) {
    final String needle = normalizeArabic(query.trim());
    if (needle.isEmpty) return true;
    if (normalizeArabic(title).contains(needle)) return true;
    if (normalizeArabic(note).contains(needle)) return true;
    if (normalizeArabic(contractorName).contains(needle)) return true;
    if (normalizeArabic(contractorLocation).contains(needle)) return true;
    for (final String trade in trades) {
      if (normalizeArabic(trade).contains(needle)) return true;
    }
    return false;
  }

  /// Whether this photo belongs under [trade].
  ///
  /// An empty or absent trade matches everything, which is what keeps a
  /// contractor who never filled in "الخدمات التي أقدمها" — and there are many
  /// — from vanishing out of the unfiltered gallery.
  bool matchesTrade(String? trade) {
    if (trade == null || trade.trim().isEmpty) return true;
    final String needed = normalizeArabic(trade.trim());
    for (final String mine in trades) {
      // Trimmed before comparing: `jobs` in `data.dart` has at least one entry
      // with a leading space (' نقل عفش'), and a raw comparison silently never
      // matches it.
      if (normalizeArabic(mine.trim()) == needed) return true;
    }
    return false;
  }

  bool matchesCity(String? city) {
    // `AllCities.cities.first` is 'الكل', the sentinel every city picker in
    // the app already uses for "no filter".
    if (city == null || city.trim().isEmpty || city == AllCities.cities.first) {
      return true;
    }
    return normalizeArabic(contractorLocation.trim()) ==
        normalizeArabic(city.trim());
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'imageUrl': imageUrl,
        'title': title,
        'note': note,
        'contractorPhone': contractorPhone,
        'contractorName': contractorName,
        'contractorImageUrl': contractorImageUrl,
        'contractorLocation': contractorLocation,
        'contractorVerified': contractorVerified,
        'trades': trades,
        'date': date,
        // Only where the API served the photograph, so a photograph saved
        // before these existed is written exactly as it was.
        if (contractorSlug.isNotEmpty) 'contractorSlug': contractorSlug,
        if (portfolioId.isNotEmpty) 'portfolioId': portfolioId,
        if (contractorId.isNotEmpty) 'contractorId': contractorId,
      };

  factory IdeaPhoto.fromJson(Map<dynamic, dynamic> e) => IdeaPhoto(
        imageUrl: asString(e['imageUrl']),
        title: asString(e['title']),
        note: asString(e['note']),
        contractorPhone: asString(e['contractorPhone']),
        contractorName: asString(e['contractorName']),
        contractorImageUrl: asString(e['contractorImageUrl']),
        contractorLocation: asString(e['contractorLocation']),
        contractorVerified: asBool(e['contractorVerified']),
        trades: asList(e['trades'])
            .map((dynamic t) => asString(t))
            .where((String t) => t.trim().isNotEmpty)
            .toList(),
        date: asString(e['date']),
        contractorSlug: asString(e['contractorSlug']),
        portfolioId: asString(e['portfolioId']),
        contractorId: asString(e['contractorId']),
      );

  /// Every portfolio photo one contractor has published, newest project first.
  ///
  /// Customers are skipped rather than filtered later: a customer account has
  /// no portfolio, and the gallery is a directory of work offered for hire.
  /// Entries with no photo are skipped too — the sheet allows a project with
  /// only a name, and a tile with nothing in it is worse than one fewer tile.
  ///
  /// [projects] stands in for `user.projects` where the works came another way: a page of C4
  /// behind «عرض كل الأعمال», past the profile's first twelve.
  static List<IdeaPhoto> fromContractor(UserModel user, {List<dynamic>? projects}) {
    if (user.wasCustomer) return const <IdeaPhoto>[];

    final List<String> trades = user.services
        .map((dynamic s) => asString(s).trim())
        .where((String s) => s.isNotEmpty)
        .toList();

    final List<IdeaPhoto> photos = <IdeaPhoto>[];
    final Set<String> seen = <String>{};

    for (final dynamic raw in projects ?? user.projects) {
      if (raw is! Map) continue;
      final ProjectModel project = ProjectModel.fromJson(raw);
      if (project.imageUrl.trim().isEmpty) continue;

      // The same photo twice in one portfolio is a duplicate publish, not two
      // pieces of work, and two identical tiles side by side read as a bug.
      final String id = IdeaPhoto.idFor(project.imageUrl);
      if (!seen.add(id)) continue;

      photos.add(IdeaPhoto(
        imageUrl: project.imageUrl,
        title: project.name,
        note: project.comment,
        contractorPhone: user.phone,
        contractorName: user.name,
        contractorImageUrl: user.imageUrl,
        contractorLocation: user.location,
        contractorVerified: user.isVerified,
        trades: trades,
        date: project.date,
        // Not its portfolioId: a book saved from here keeps sending what it sent (N3).
        album: project.photos,
      ));
    }

    // Newest work first, so a contractor's most recent job is the one that
    // represents them. String dates sort correctly here because they are all
    // `DateTime.toString()` output, which is ISO-ordered.
    photos.sort((IdeaPhoto a, IdeaPhoto b) => b.date.compareTo(a.date));
    return photos;
  }
}

/// One photo inside a book, plus whatever the person saving it wanted to
/// remember about it.
///
/// The photo is stored **by value**, not by reference. That is the whole
/// difference between a shortlist and a mood board: a contractor who deletes a
/// project must not silently empty the customer's book, and a book assembled
/// over three weeks has to still show the same pictures on the day it is sent
/// to somebody. The cost is that a contractor who *renames* a project does not
/// update a copy already saved, which is the right way round.
///
/// One thing is NOT kept by value: the contractor's «موثق» seal
/// ([IdeaPhoto.contractorVerified]). It is a claim about the contractor, not
/// the picture, so the server answers it as the contractor holds it today
/// (migration 0547), and a badge a moderator removes leaves the book too.
class IdeaItem {
  IdeaItem({
    required this.photo,
    this.note = '',
    this.savedAt = '',
  });

  final IdeaPhoto photo;

  /// The customer's own note — "مثل هذا لكن رخام أفتح". Shown to whoever the
  /// book is later sent to, which is the point of allowing it at all.
  String note;

  final String savedAt;

  String get id => photo.id;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'photo': photo.toJson(),
        'note': note,
        'savedAt': savedAt,
      };

  factory IdeaItem.fromJson(Map<dynamic, dynamic> e) {
    final dynamic photo = e['photo'];
    return IdeaItem(
      photo: IdeaPhoto.fromJson(photo is Map ? photo : const <String, dynamic>{}),
      note: asString(e['note']),
      savedAt: asString(e['savedAt']),
    );
  }
}

/// A named collection of saved inspiration photos — a دفتر أفكار.
///
/// Modelled on the one feature Houzz is actually built around: a customer
/// collects pictures of what they want long before they know who should build
/// it, and then hands the collection to a professional. The last half of that
/// sentence is what makes this more than a favourites list here — see
/// [referenceImages], which is what a book contributes to a project request.
class Ideabook {
  Ideabook({
    required this.id,
    required this.title,
    required this.createdAt,
    required this.updatedAt,
    List<IdeaItem>? items,
    this.pending = false,
  }) : items = <IdeaItem>[...?items];

  /// Document id under `users/{phone}/ideabooks`. Generated on the device so a
  /// book created offline keeps the same identity when it reaches the server.
  final String id;

  String title;

  final String createdAt;
  String updatedAt;

  /// An edit made here that the API's mirror has not taken yet — its N3 failed, or it has
  /// not been sent: a book minted an id at a sync, or one re-keyed while this copy was the
  /// newer. Sent at the next sync. Kept with this device's copy ([encode]) and never in
  /// [toJson].
  bool pending;

  /// Newest save first — the order the book is rendered in, and the order the
  /// cover is taken from.
  final List<IdeaItem> items;

  int get count => items.length;

  bool get isEmpty => items.isEmpty;

  bool get isFull => items.length >= kMaxIdeabookItems;

  /// This book under another id, or with another creation time — the same
  /// title, times and photos otherwise.
  Ideabook copyWith({String? id, String? createdAt}) => Ideabook(
        id: id ?? this.id,
        title: title,
        createdAt: createdAt ?? this.createdAt,
        updatedAt: updatedAt,
        items: items,
        pending: pending,
      );

  /// A book's time as a time. A copy a phone wrote carries
  /// `DateTime.toString()` — local, no zone, a space before the hour — and a
  /// copy the API serves carries ISO 8601 in UTC, a `T` there. Compared as
  /// strings the `T` sorts after every space, so a server copy read as newer
  /// than any edit made on the phone that day, whatever the hours said. One
  /// that does not parse is the oldest there is.
  static DateTime timeOf(String at) => DateTime.tryParse(at.trim()) ?? _never;

  static final DateTime _never = DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);

  /// The most recently saved photo, drawn as the book's cover.
  String get coverUrl => items.isEmpty ? '' : items.first.photo.imageUrl;

  bool contains(String photoId) =>
      items.any((IdeaItem item) => item.id == photoId);

  IdeaItem? itemFor(String photoId) {
    for (final IdeaItem item in items) {
      if (item.id == photoId) return item;
    }
    return null;
  }

  /// Every trade represented in the book, most common first.
  ///
  /// This is what pre-selects the trades on a request published from a book:
  /// somebody who saved six photos of tiling is asking for a مبلط, and making
  /// them say so again is a step that exists only because the app did not
  /// bother to read what they had already told it.
  List<String> get trades {
    final Map<String, int> counts = <String, int>{};
    for (final IdeaItem item in items) {
      for (final String trade in item.photo.trades) {
        final String key = trade.trim();
        if (key.isEmpty) continue;
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    final List<String> ordered = counts.keys.toList()
      ..sort((String a, String b) => counts[b]!.compareTo(counts[a]!));
    return ordered;
  }

  /// The photos this book contributes to a request, newest first.
  ///
  /// Capped at [kMaxIdeaReferenceImages] because that is what the request
  /// document and its rules accept.
  List<String> get referenceImages => items
      .map((IdeaItem item) => item.photo.imageUrl)
      .where((String url) => url.isNotEmpty)
      .take(kMaxIdeaReferenceImages)
      .toList();

  /// The contractors whose work is in this book, in save order and without
  /// repeats.
  ///
  /// A book is also a shortlist that the customer did not realise they were
  /// building, and this is what lets the request they publish from it invite
  /// exactly those people to quote.
  List<String> get contractorPhones {
    final List<String> phones = <String>[];
    for (final IdeaItem item in items) {
      final String phone = item.photo.contractorPhone.trim();
      if (phone.isEmpty || phones.contains(phone)) continue;
      phones.add(phone);
    }
    return phones;
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'title': title,
        'createdAt': createdAt,
        'updatedAt': updatedAt,
        'items': items.map((IdeaItem item) => item.toJson()).toList(),
      };

  factory Ideabook.fromJson(Map<dynamic, dynamic> e) => Ideabook(
        id: asString(e['id']),
        title: asString(e['title']),
        createdAt: asString(e['createdAt']),
        updatedAt: asString(e['updatedAt']),
        pending: e['pending'] == true,
        items: asList(e['items'])
            .whereType<Map<dynamic, dynamic>>()
            .map(IdeaItem.fromJson)
            // A saved item with no photo cannot be rendered and cannot be sent
            // to anybody; dropping it on read is how a partially-written
            // document heals itself on the next save.
            .where((IdeaItem item) => item.photo.imageUrl.isNotEmpty)
            .toList(),
      );

  String encode() => jsonEncode(<String, dynamic>{...toJson(), if (pending) 'pending': true});

  static Ideabook? decode(String raw) {
    try {
      final dynamic parsed = jsonDecode(raw);
      if (parsed is! Map) return null;
      final Ideabook book = Ideabook.fromJson(parsed);
      return book.id.isEmpty ? null : book;
    } catch (_) {
      // A preferences entry written by an older build, or truncated by a
      // crash mid-write. One unreadable book must not cost the others.
      return null;
    }
  }

  /// Trims a user-supplied title to something a card can render.
  ///
  /// Empty is allowed *in*, and turned into the default here rather than
  /// refused, so a person who taps "حفظ" on an untouched field still gets a
  /// book instead of an error.
  static String cleanTitle(String raw) {
    final String trimmed = raw.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (trimmed.isEmpty) return defaultTitle;
    return cutText(trimmed, kMaxIdeabookTitleLength);
  }

  static String cleanNote(String raw) {
    final String trimmed = raw.trim().replaceAll(RegExp(r'\s+'), ' ');
    return cutText(trimmed, kMaxIdeaNoteLength);
  }

  static const String defaultTitle = 'أفكاري';
}

extension on int {
  /// `hashCode` can be negative, and a leading '-' in an id reads as a typo.
  String toUnsignedString() => toUnsigned(32).toRadixString(36);
}
