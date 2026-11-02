// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
export 'package:real_state/data/api/page.dart' show PageCursor;

import '../../models/sponsored_ad_model.dart';

/// One page of announcements plus the cursor needed to ask for the next one.
///
/// The cursor is handed back to the caller rather than cached in a field on the
/// service, for the reason `NotificationsFirestore` spells out and
/// `UsersFirestore._QueryCursor` was built to fix: two screens sharing one
/// cursor trample each other and produce skipped or duplicated pages, each of
/// them a billed read. The home strip and the admin panel are alive at the same
/// time and walk this same collection at different speeds, so they must each
/// hold their own position.
class SponsoredAdsPage {
  const SponsoredAdsPage({
    required this.ads,
    required this.cursor,
    required this.exhausted,
    this.truncated = false,
  });

  /// Nothing left to read — and no query was issued to find that out.
  static const SponsoredAdsPage end = SponsoredAdsPage(
    ads: <SponsoredAd>[],
    cursor: null,
    exhausted: true,
  );

  final List<SponsoredAd> ads;

  /// Pass back as `startAfter` to advance. `null` once the end is reached.
  final PageCursor? cursor;

  /// No further page exists behind this one.
  final bool exhausted;

  /// The read took a limit and no cursor, and came back FULL: rows may exist past it that no read
  /// reaches yet (G12, H9, I8 and D9 take a limit of fifty and no cursor), so the list is not
  /// known to be whole. [exhausted] says no further page can be read; this says the end is not the
  /// end of the owner's rows (rev22, N-c on RUN-ENDED).
  final bool truncated;

  /// The same page with [ads] narrowed, for callers that post-filter.
  ///
  /// Keeps the cursor and the verdict intact: filtering every row out of a page
  /// says nothing about whether more pages exist, and losing the cursor here
  /// would restart the walk from the top.
  SponsoredAdsPage withAds(List<SponsoredAd> filtered) => SponsoredAdsPage(
        ads: filtered,
        cursor: cursor,
        exhausted: exhausted,
      );
}

/// Data access for the sponsored announcements at `sponsoredAds/{id}`.
///
/// ## The one rule this file exists to keep
///
/// A client may **create** a document at [SponsoredAdStatus.pending] and may
/// edit or retire its own. Nothing else. Moving an ad to `approved` is
/// [decide], which is written to be callable only from an admin's device and is
/// refused by `firestore.rules` for anybody else — the same asymmetry that
/// makes the verification badge worth anything. If that write were open, the
/// review step would be decoration: an author could approve their own ad and be
/// on the home screen of every install in the country before anyone looked.
///
/// ## Reads are open, and that is deliberate
///
/// Approved ads are read by guests, who have no identity at all — the home
/// screen is the first thing a new install sees and the strip is at the top of
/// it. So there is no read rule to write beyond "true". A pending ad is
/// therefore also readable by anyone who guesses a document id, which is
/// accepted: it holds nothing the author is not actively asking to broadcast.
class SponsoredAdsFirestore implements SponsoredAdsWrites, SponsoredAdsOwnerReads, SponsoredAdsReads {
  /// Firestore does not tell the moderators; the cubit writes their inbox after the write.
  @override
  bool get moderatorsAreTold => false;

  /// The ad page dials the publisher's number when no contact was typed.
  @override
  bool get showsAccountPhoneWithoutContact => true;

  /// No renewal of its own: here it is an edit with a fresh expiry
  /// ([updateContent], through [SponsoredCubit.renew]).
  @override
  bool get renewsByDoor => false;

  @override
  Future<void> renew(String id) =>
      throw UnsupportedError('Firestore renews by an edit (SponsoredCubit.renew)');

  /// A document is the whole advert: the strip opens it as it is.
  @override
  bool get cardsAreWhole => true;

  /// The document carries its own count ([incrementViews]).
  @override
  bool get countsViews => true;

  /// The strip's candidates: one page of approved documents, newest first. Expiry and the pause
  /// switch cannot be in the query (the range slot is the `date` ordering — see [fetchPage]), so
  /// a page-sized read buys the headroom `SponsoredCubit.visibleStrip` narrows to what is live.
  @override
  Future<SponsoredAdsPage> fetchStrip() => fetchPage(status: SponsoredAdStatus.approved, limit: pageSize);

  /// One of mine, whole: the document itself (H4f-2).
  @override
  Future<SponsoredAd?> fetchMineDetail(String id, {required String phone}) => fetchById(id);

  SponsoredAdsFirestore({FirebaseFirestore? firestore})
      : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never in the initializer list — see the note in
  /// `UsersFirestore`. `FirebaseFirestore.instance` throws before Firebase is
  /// initialised, and an eager binding would make constructing a cubit that
  /// holds one of these require a live Firebase before any method is called.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  /// Documents fetched per page. Matches `UsersFirestore.pageSize`, so a list
  /// of ads scrolls at the same rate as every other list in the app.
  static const int pageSize = 15;

  /// How many ads the home strip asks for.
  ///
  /// Smaller than [pageSize] on purpose. The strip is a horizontal carousel
  /// nobody swipes to the end of, and it is fetched on *every* cold start of
  /// the home screen — so this number is paid by every user, every launch. Six
  /// is more than fits on screen and less than a full page of reads.
  static const int stripSize = 6;

  CollectionReference<Map<String, dynamic>> get _ads =>
      dB.collection('sponsoredAds');

  /// Writes a new announcement and returns its document id.
  ///
  /// [SponsoredAd.toJson] deliberately omits the admin-owned fields, so this
  /// cannot create a document that arrives pre-approved even if a caller
  /// constructed the model with `status: approved`. The rules pin it as well —
  /// two locks on the one thing that must not slip.
  @override
  Future<String> publish(SponsoredAd ad) async {
    final Map<String, dynamic> data = ad.toJson();
    // Belt and braces over `toJson`: whatever the model was constructed with,
    // what reaches the collection is pending. A future edit to `toJson` that
    // starts round-tripping `status` cannot quietly turn this into a
    // self-approving write.
    data['status'] = SponsoredAdStatus.pending.name;
    final DocumentReference<Map<String, dynamic>> doc = await _ads.add(data);
    return doc.id;
  }

  /// One page of announcements, ordered newest first.
  ///
  /// [status] narrows to a single review state; `null` reads every state, which
  /// is what the admin's "الكل" tab wants. Both shapes are covered by the
  /// indexes declared in `firestore.indexes.json`.
  ///
  /// Expiry is **not** filtered here. Firestore allows range filters on only
  /// one field per query and `date` already holds it as the sort key, so
  /// `expiresAt > now` cannot be added without giving up the ordering. The
  /// caller drops expired ads instead — see [SponsoredAd.isExpired].
  Future<SponsoredAdsPage> fetchPage({
    SponsoredAdStatus? status,
    PageCursor? startAfter,
    int? limit,
  }) {
    Query<Map<String, dynamic>> query = _ads;
    if (status != null) {
      query = query.where('status', isEqualTo: status.name);
    }
    return _run(
      query.orderBy('date', descending: true),
      startAfter: startAfter,
      limit: limit ?? pageSize,
    );
  }

  /// One page of [phone]'s own announcements, whatever their status.
  ///
  /// Every state, deliberately: this is the screen where an author finds out
  /// their ad was refused and why, so hiding rejected ones would hide the only
  /// place the [SponsoredAd.reviewNote] is ever shown.
  @override
  Future<SponsoredAdsPage> fetchByPublisher(
    String phone, {
    PageCursor? startAfter,
    int? limit,
  }) {
    if (phone.trim().isEmpty) {
      return Future<SponsoredAdsPage>.value(SponsoredAdsPage.end);
    }
    return _run(
      _ads
          .where('publisherPhone', isEqualTo: phone)
          .orderBy('date', descending: true),
      startAfter: startAfter,
      limit: limit ?? pageSize,
    );
  }

  /// A single announcement by id, or `null` when it has been deleted.
  ///
  /// One document read by known path. Used by the notification deep link, where
  /// the ad may well be gone by the time the author taps the row.
  @override
  Future<SponsoredAd?> fetchById(String id) async {
    if (id.trim().isEmpty) return null;
    final DocumentSnapshot<Map<String, dynamic>> doc = await _ads.doc(id).get();
    final Map<String, dynamic>? data = doc.data();
    if (!doc.exists || data == null) return null;
    return SponsoredAd.fromJson(data, id: doc.id);
  }

  /// Records an admin's decision.
  ///
  /// Writes only the four review fields, so an approval cannot disturb the
  /// author's copy — a `set` of a whole model here would let an admin's stale
  /// in-memory document overwrite an edit the author made in the meantime.
  ///
  /// [note] is cleared on approval rather than left behind: a note is the
  /// reason for a refusal, and leaving last month's rejection text attached to
  /// an ad that has since been let through would show the author a refusal for
  /// an ad that is live.
  Future<void> decide({
    required String id,
    required SponsoredAdStatus status,
    required String adminPhone,
    String note = '',
  }) async {
    await _ads.doc(id).update(<String, dynamic>{
      'status': status.name,
      'reviewNote': status == SponsoredAdStatus.rejected ? note.trim() : '',
      'reviewedAt': DateTime.now().toString(),
      'reviewedBy': adminPhone,
    });
  }

  /// The author's own pause switch. See [SponsoredAd.isActive] — this must not
  /// touch [SponsoredAd.status], because pausing is not withdrawing from
  /// review and resuming must not require a second approval.
  @override
  Future<void> setActive({required String id, required bool isActive}) async {
    await _ads.doc(id).update(<String, dynamic>{'isActive': isActive});
  }

  /// Replaces the editable body of an ad.
  ///
  /// Editing sends it back to [SponsoredAdStatus.pending], and that is the
  /// whole reason this is a separate method from a plain `update`. An approved
  /// ad whose text can be rewritten in place is an unreviewed ad on the home
  /// screen — an author could publish something innocuous, wait for the badge,
  /// and swap in anything they liked. Re-review is what closes that.
  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async {
    final Map<String, dynamic> data = ad.toJson();
    data['status'] = SponsoredAdStatus.pending.name;
    data['reviewNote'] = '';
    data['reviewedAt'] = '';
    data['reviewedBy'] = '';
    await _ads.doc(ad.id).update(data);
    return SponsoredAdStatus.pending;
  }

  /// Removes an announcement outright. The author's own delete, and the
  /// admin's takedown, are the same operation.
  @override
  Future<void> delete(String id) async {
    await _ads.doc(id).delete();
  }

  /// Counts one opening of the detail page.
  ///
  /// Never throws: a view counter that fails must not cost the reader the page
  /// they were opening. Deduplication is the caller's job — see
  /// `SponsoredCubit.openAd` — so this is at most one write per user per ad.
  Future<void> incrementViews(String id) async {
    try {
      await _ads.doc(id).update(<String, dynamic>{
        'views': FieldValue.increment(1),
      });
    } catch (_) {
      // A missing document (deleted between the tap and the write) and a denied
      // write both land here, and neither is worth surfacing.
    }
  }

  /// Runs [query] one page at a time and maps the documents.
  ///
  /// A page shorter than [limit] proves the end of the data, so no `count()`
  /// aggregation is involved — the same reasoning as `UsersFirestore._paginate`,
  /// where the aggregations were both an extra billed operation and a
  /// correctness trap.
  Future<SponsoredAdsPage> _run(
    Query<Map<String, dynamic>> query, {
    required PageCursor? startAfter,
    required int limit,
  }) async {
    Query<Map<String, dynamic>> paged = query.limit(limit);
    if (startAfter != null) paged = paged.startAfterDocument(startAfter.token as DocumentSnapshot<Object?>);

    final QuerySnapshot<Map<String, dynamic>> snapshot = await paged.get();
    // Never `.last` on an unchecked list: an empty page is end-of-data, not
    // `Bad state: No element`.
    if (snapshot.docs.isEmpty) return SponsoredAdsPage.end;

    return SponsoredAdsPage(
      ads: snapshot.docs
          .map((QueryDocumentSnapshot<Map<String, dynamic>> doc) =>
              SponsoredAd.fromJson(doc.data(), id: doc.id))
          .toList(),
      cursor: PageCursor(snapshot.docs.last),
      exhausted: snapshot.docs.length < limit,
    );
  }
}
