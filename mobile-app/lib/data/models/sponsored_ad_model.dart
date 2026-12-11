// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../arabic_text.dart';
import 'json_parsing.dart';
import 'property_model.dart' show kNoPersonName;

/// NO PROPERTY IN A SPONSORED ADVERT (legal issue 10; the owner, 8 Dec 2026, choosing «block property in sponsored ads»: «a a
/// form. and the admin will check this»). REGA's advertising rules (2026, Article 8(5)) allow no property advertisement without
/// its licence anywhere on the platform, and a sponsored advert carries no licence and passes no licence check: a property is
/// advertised on the properties board, through «أضف عقارك», with its ad licence number checked at REGA. The form says so to
/// the publisher, and the moderator is reminded to check it and given the refusal's words.
const String kSponsoredNoPropertyTitle = 'لا يُقبل عرض عقار للبيع أو الإيجار في الإعلان الممول';

/// The form's sentence under [kSponsoredNoPropertyTitle]: why, where a property goes instead, and what happens to one that does.
const String kSponsoredNoPropertyBody = 'يشترط نظام الهيئة العامة للعقار ترخيص إعلان لكل عقار يُعرض. لعرض عقارك أضفه من «أضف عقارك» '
    'في صفحة العقارات مع رقم ترخيص الإعلان. ويُرفض عند المراجعة كل إعلان ممول يعرض عقارًا للبيع أو الإيجار.';

/// What the moderator reads above the decision, on the queue and on the opened advert.
const String kSponsoredNoPropertyCheck = 'قبل الاعتماد: تحقق أن الإعلان لا يعرض عقارًا للبيع أو الإيجار. إن كان يعرض عقارًا فارفضه.';

/// The refusal dialog's one-tap reason, and the words it writes: they reach the publisher in the refusal's notice.
const String kSponsoredNoPropertyReasonChip = 'يعرض عقارًا';
const String kSponsoredNoPropertyReason = 'رُفض إعلانك لأنه يعرض عقارًا للبيع أو الإيجار، والإعلان الممول لا يُقبل لذلك: يشترط '
    'نظام الهيئة العامة للعقار ترخيص إعلان لكل عقار. أضف عقارك من «أضف عقارك» في صفحة العقارات مع رقم ترخيص الإعلان.';

/// How many photos one announcement may carry.
///
/// Four, where a project request gets six ([kMaxRequestImages]). A request is
/// documentation — the state of a site somebody has to quote on — and wants as
/// many angles as the customer can take. An announcement is a pitch: the card
/// shows one photo and the detail page lays the rest out in a strip, and past
/// four the strip becomes a scroll of its own. It is also the number
/// the API enforces (ad-routes.ts), so this is a ceiling on what somebody can push
/// into a document other people's screens render, not a target.
const int kMaxAdImages = 4;

/// How long an approved announcement stays in the strip, in days.
///
/// An advertisement that never expires is not an advertisement, it is a
/// permanent fixture — and the top of the home screen is the most valuable
/// space in the app. Thirty days is long enough that a contractor is not
/// re-posting weekly, and short enough that the strip cannot silently fill with
/// work that was finished in the spring.
///
/// Enforced by the server, whose strip (I1) answers only what is live, and
/// said on the client by [SponsoredAd.isExpired]. On Firestore, which cannot
/// express "approved AND not expired AND newest first" without a second range
/// filter on a different field to the sort, the query asked for
/// approved-and-newest and the model dropped the stale ones, with no Cloud
/// Function behind it.
const int kSponsoredAdDurationDays = 30;

/// Which side of the market an announcement comes from.
///
/// The two are not cosmetic variants of each other — they are read by opposite
/// people, and the card has to say which it is before anyone reads the text.
/// A contractor scrolling past "أبحث عن نجار مسلح بالرياض" is looking at work
/// they can take; a customer scrolling past the same words would be looking at
/// a competitor. Nothing else in the app carries both directions in one feed,
/// which is exactly why this one needs the label.
///
/// Persisted by `.name`, never by index, so re-ordering these constants can
/// never relabel documents already written in production. An unrecognised value
/// degrades to [offering] — the same forward-compatibility rule every other
/// enum in this data layer follows.
enum SponsoredAdKind {
  /// Someone advertising what they do or sell. A contractor promoting their
  /// crew, a supplier promoting a delivery of block.
  offering,

  /// Someone advertising what they need. A site looking for a قصار, a customer
  /// after a specific machine.
  seeking;

  /// The chip drawn on the card and at the head of the detail page.
  String get label {
    switch (this) {
      case SponsoredAdKind.offering:
        return 'يقدم خدمة';
      case SponsoredAdKind.seeking:
        return 'يبحث عن';
    }
  }

  /// What the publish form calls this option, where the user is choosing
  /// between them in the first person rather than reading a label about
  /// somebody else.
  String get formLabel {
    switch (this) {
      case SponsoredAdKind.offering:
        return 'أقدم خدمة أو منتج';
      case SponsoredAdKind.seeking:
        return 'أبحث عن خدمة أو منتج';
    }
  }
}

SponsoredAdKind _kindFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final SponsoredAdKind kind in SponsoredAdKind.values) {
    if (kind.name == raw) return kind;
  }
  return SponsoredAdKind.offering;
}

/// Where an announcement stands with the admin who has to let it through.
///
/// The whole point of the sponsored strip is that it sits above everything else
/// on the home screen, which means it is the one surface in the app where
/// anybody can put arbitrary text in front of every user without a single
/// person choosing to look at it. Every other feed here is opt-in by scrolling;
/// this one is not. So it is the one surface that is reviewed *before* it is
/// shown rather than reported afterwards.
///
/// Persisted by `.name` and unknown values degrade to [pending] — the safe
/// direction, and the opposite of how [SponsoredAdKind] degrades. A build that
/// does not recognise a status must never render it as approved: the failure
/// mode of guessing wrong here is unreviewed content on the home screen.
///
/// **Client-writable only in one direction.** The publish form may create a
/// document at [pending]; nothing but a moderator may move it off (I11) —
/// the asymmetry is the feature, exactly as it is for
/// [VerificationStatus].
enum SponsoredAdStatus {
  /// Submitted, waiting for an admin. Visible to its author and to admins,
  /// nobody else.
  pending,

  /// Let through. This is the only status that reaches the boards.
  approved,

  /// Refused. Carries a [SponsoredAd.reviewNote] the author can act on, for the
  /// same reason a rejected verification does: a refusal with no reason is a
  /// dead end, and the author's only recourse is to post the same thing again.
  rejected;

  String get label {
    switch (this) {
      case SponsoredAdStatus.pending:
        return 'قيد المراجعة';
      case SponsoredAdStatus.approved:
        return 'منشور';
      case SponsoredAdStatus.rejected:
        return 'مرفوض';
    }
  }
}

SponsoredAdStatus _statusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final SponsoredAdStatus status in SponsoredAdStatus.values) {
    if (status.name == raw) return status;
  }
  return SponsoredAdStatus.pending;
}

/// One sponsored announcement, at `sponsoredAds/{id}`.
///
/// ## Why this is a top-level collection
///
/// Every other user-authored thing in this app hangs off its author —
/// `users/{phone}/goods`, `users/{phone}/askedServices`. Announcements do not,
/// for one reason: the two queries that matter both cut *across* authors.
/// The home strip asks "every approved ad, newest first" and the admin queue
/// asks "every pending ad, oldest first", and neither has an author to scope
/// to. A subcollection would make both of them collection-group queries whose
/// documents cannot be reached by path afterwards, which is what the
/// [publisherPhone] field would then have to reconstruct anyway.
///
/// ## What is denormalised onto it, and why
///
/// [publisherName] and [publisherImageUrl] are copied from the author's account
/// at publish time. The card and the detail page draw an avatar and a name, and
/// reading `users/{publisherPhone}` for each of them would make one strip of
/// five ads cost five extra document reads every time the home screen is built.
/// They are a snapshot: an author who later changes their photo keeps the old
/// one on ads already published, which is the accepted trade in this codebase —
/// `AskedService.customerName` and `ServiceApplication.customerName` work the
/// same way.
///
/// The authority for who published this is [publisherPhone] and only
/// [publisherPhone]. The name and photo are decoration; tapping the avatar
/// re-reads the live account by phone rather than trusting the copy.
class SponsoredAd {
  SponsoredAd({
    required this.id,
    required this.title,
    required this.details,
    required this.publisherPhone,
    required this.publisherName,
    required this.date,
    this.kind = SponsoredAdKind.offering,
    this.publisherImageUrl = '',
    this.contactPhone = '',
    this.location = '',
    this.price = '',
    this.status = SponsoredAdStatus.pending,
    this.reviewNote = '',
    this.reviewedAt = '',
    this.reviewedBy = '',
    this.isActive = true,
    this.views = 0,
    this.takenDown = false,
    this.expiresAt = '',
    this.districtName = '',
    this.locationUrl = '',
    List<String>? services,
    List<String>? images,
    List<String?>? uploadIds,
  })  : services = <String>[...(services ?? const <String>[])],
        uploadIds = <String?>[...(uploadIds ?? const <String?>[])],
        // Capped in the constructor rather than only at the picker, so no
        // construction path — an edit, a test, a document written by a newer
        // build — can produce an ad carrying more photos than the UI lays out.
        images = <String>[
          ...(images ?? const <String>[]).take(kMaxAdImages),
        ];

  /// The ad's id, the API's. Assigned by the server on create, so it is
  /// **not** part of [toJson].
  final String id;

  /// The one line that has to earn the tap. Kept short by the form and by
  /// the API (ad-routes.ts), because the card lays out two lines and no more.
  String title;

  /// The body of the announcement, shown in full only on the detail page.
  String details;

  /// Which direction this ad runs in. See [SponsoredAdKind].
  SponsoredAdKind kind;

  /// The account that published it. The authority for ownership, for the
  /// avatar tap, and for block filtering.
  final String publisherPhone;

  /// The advertiser's display name, as the API gives it on every read of the advert (the strip, the page, «إعلاناتي», the queue): live
  /// from their account since 0518, not a copy taken at publish time (the owner, 25 Nov 2026, pathwalk item 37: «the advertiser's real
  /// display name everywhere»). '' for an account with no name, and for an advert built before the first read lands: draw
  /// [publisherLabel], which says «أحد المستخدمين» then.
  String publisherName;

  /// Snapshot of the author's photo at publish time. Empty is normal — plenty
  /// of accounts have no picture, and the card draws a placeholder.
  String publisherImageUrl;

  /// The number to call about this ad, which is **not** always
  /// [publisherPhone].
  ///
  /// A contractor whose account is registered to their personal mobile may want
  /// enquiries going to the office, and an ad is the one place in this app
  /// where that distinction is worth carrying: it is a broadcast, so it gets
  /// the traffic. An advert keeps only the number typed (the owner's answer BC),
  /// so empty means no number at all and the page draws no contact buttons
  /// ([callablePhone]).
  String contactPhone;

  /// City, drawn from `AllCities`. Empty means the ad is not tied to one, which
  /// is honest for a supplier who delivers Kingdom-wide.
  String location;

  /// The district, and the maps link the advertiser typed: what the advert's page publishes the moment a moderator approves it
  /// (goods E2b, the G7 lesson). FILLED BY THE MODERATORS' QUEUE ALONE (`AdQueueApi`, from I10's row): the district's name from the
  /// catalogue, or the words typed for a migrated advert; the link as typed. Every other read leaves both '' (the public page,
  /// «إعلاناتي»), and only the page opened with the queue's decision bar draws them ([SponsoredAdPage.reviewBar]), for the moderator
  /// to read before approving.
  final String districtName;
  final String locationUrl;

  /// The trades this ad is about, drawn from `jobs` in `data.dart`.
  ///
  /// **An empty list means uncategorised, and uncategorised ads stay visible to
  /// everyone** — the same rule [AskedService.services] follows, for the same
  /// reason: dropping them out of a filtered view would silently delete them
  /// from the only screen that shows them.
  List<String> services;

  /// The asking price or the budget, as text.
  ///
  /// A `String` for exactly the reason [GoodModel.price] is one: real listings
  /// hold "قابل للتفاوض" and "حسب الكمية" as often as they hold a number, and
  /// parsing eagerly is what used to take the goods page down. [numericPrice]
  /// reads it defensively when a number is genuinely needed.
  String price;

  /// Photos. Full-size download URLs from [Storage.uploadImage], so each
  /// carries the resolution ladder and `RemoteImage` pulls a thumbnail for the
  /// card rather than the full file.
  List<String> images;

  /// The uploads behind [images], in the same order (H4f-2): what I3/I4 take,
  /// never an address. TRANSIENT — the document shape carries addresses, so
  /// `toJson` leaves this out and `fromJson` reads none from the map; the form
  /// fills it from its `PickedPhoto`s. Null for a photograph the migration carried
  /// over as an address, which an API edit keeps by that address (H4i).
  List<String?> uploadIds;

  /// Creation timestamp in the app-wide `DateTime.now().toString()` format,
  /// which is lexicographically ordered — so a string sort on this field is a
  /// chronological sort, as Firestore's was, and comparing two of them never throws the
  /// way `DateTime.parse` can.
  final String date;

  /// When this ad drops out of the strip, in the same sortable format as
  /// [date]. Empty on any document written without one, which reads as
  /// never-expiring — see [isExpired].
  String expiresAt;

  /// Where the admin review stands. Server- and admin-owned; never sent back by
  /// the publishing client after creation.
  SponsoredAdStatus status;

  /// Why the last decision went the way it did, shown to the author on their
  /// own ad so a rejection is actionable rather than a dead end.
  String reviewNote;

  /// When the decision was taken, and which admin took it. Recorded so a
  /// disputed removal can be traced to a person rather than to "the app".
  String reviewedAt;
  String reviewedBy;

  /// The author's own switch, independent of [status].
  ///
  /// Approval is the admin's answer and this is the author's: a contractor
  /// whose crew is booked out wants their ad down today, without withdrawing it
  /// from review or losing the approval they already have. Turning it back on
  /// must not re-open review — it was approved, and pausing it changed nothing
  /// about the content.
  ///
  /// Defaults to `true`, so an ad written without the field reads as running.
  bool isActive;

  /// TAKEDOWN READ-ONLY: hidden after a report's review and served only to its owner, on their own
  /// list (0384). Read-only there: its detail answers 404 and every write on it is refused.
  final bool takenDown;

  /// How many people have opened the detail page.
  ///
  /// The author's own list and page read it from `/me/ads` (`adJsonFromMine`); the public
  /// advert serves none (`adJsonFromPublic` sets 0), so a page draws it only when it is above 0.
  /// An opening is recorded through I7 (`countOpening` in views_api.dart): signed in, once per
  /// device, and the server's `content_view` counts each viewer once a day (0160). The Firebase
  /// build's count, as [AskedService.views] was: Deduplicated per device in `shared_preferences`
  /// and incremented with `FieldValue.increment`.
  int views;

  /// The advertiser as a card or a page names them: the display name, trimmed, or [kNoPersonName] (the boards' words for an owner with none, `ChatApi.someone`). One answer for the strip card, the
  /// page, the chat the page opens and the report menu, so no surface says «أحد المستخدمين» where another says the name.
  String get publisherLabel => publisherName.trim().isEmpty ? kNoPersonName : publisherName.trim();

  /// The number to dial: the one typed for the ad, and no other (the owner's answer BC).
  String get callablePhone => contactPhone.trim();

  bool get hasImages => images.isNotEmpty;

  /// The photo the card draws, or `null` when there is none.
  String? get coverImage => images.isEmpty ? null : images.first;

  /// Whether [expiresAt] is in the past.
  ///
  /// String comparison, not date parsing: both sides are in the app-wide
  /// sortable format, so `<=` on the strings is `<=` on the instants — and a
  /// malformed stored value cannot throw here the way `DateTime.parse` would.
  /// That holds because every converter stamps the wire's
  /// ISO instant in that format first (`adEndFromWire`: the strip, the page,
  /// «إعلاناتي»); one that passed the wire's string on would compare a 'T'
  /// against the ' ' of "now" (R22-RN-1).
  /// An empty [expiresAt] never expires, which is what every document written
  /// before the field existed reads as. Erring towards *not* expiring is
  /// deliberate: the alternative would silently empty the strip.
  bool get isExpired {
    final String until = expiresAt.trim();
    if (until.isEmpty) return false;
    return until.compareTo(DateTime.now().toString()) <= 0;
  }

  /// Whether the advert holds NO run yet, so its approval is what gives it one: a first approval, or a renewal (`ad_renew`, 0349, leaves no
  /// run held). Then the moderator chooses the run (the owner, 25 Nov 2026, pathwalk item 39: «approving an ad asks a duration»). One that
  /// still holds a run (an approved advert its publisher edited) keeps it through the approval, because a moderator cannot extend what was
  /// sold (`ad_review`, 0253: `coalesce(expires_at, now() + run)`), so asking him for a number there would promise what the server will not do.
  bool get awaitsItsRun => expiresAt.trim().isEmpty;

  /// Whether this ad belongs between the listings of the boards right now.
  ///
  /// All three conditions, every time. [status] is the admin's answer,
  /// [isActive] is the author's, and [isExpired] is the clock's, and an ad
  /// needs all three to say yes. This is the single definition of "live" — the
  /// strip, the detail page and the admin panel all ask it rather than
  /// re-deriving it, so they cannot come to different conclusions about the
  /// same document.
  bool get isLive =>
      status == SponsoredAdStatus.approved && isActive && !isExpired;

  /// Whether the author is still waiting to hear.
  bool get isAwaitingReview => status == SponsoredAdStatus.pending;

  /// Days left before expiry, or `null` when it never expires or already has.
  ///
  /// Shown to the author on their own ad. Rounds up, so an ad with six hours
  /// left reads as "يوم واحد" rather than as zero days — reporting zero to
  /// somebody whose ad is still running would be wrong in the direction that
  /// makes them re-post.
  int? get daysRemaining {
    final String until = expiresAt.trim();
    if (until.isEmpty || isExpired) return null;
    final DateTime? end = DateTime.tryParse(until);
    if (end == null) return null;
    final Duration left = end.difference(DateTime.now());
    if (left.isNegative) return null;
    return left.inHours <= 0 ? 1 : (left.inHours / 24).ceil();
  }

  /// The numeric price, or `null` when the field holds no usable number.
  ///
  /// Byte for byte the behaviour of [GoodPrice.numericPrice] — both delegate
  /// to [parseLoosePrice], so the two marketplaces cannot drift apart.
  num? get numericPrice => parseLoosePrice(price);

  bool get hasPrice => price.trim().isNotEmpty;

  /// Whether this ad matches a free-text [query].
  ///
  /// Folds both sides through `normalizeArabic` so "كهربايي" finds "كهربائي",
  /// and runs over the title, the body, the city and the trades — the four
  /// things somebody would actually type. An empty query matches everything, so
  /// a cleared search box restores the list rather than emptying it.
  ///
  /// Client-side over the pages already fetched, like every other search in
  /// this app: the API's strip and lists take no text query, as Firestore had
  /// no substring search.
  bool matchesQuery(String query) {
    final String needle = normalizeArabic(query.trim());
    if (needle.isEmpty) return true;

    if (normalizeArabic(title).contains(needle)) return true;
    if (normalizeArabic(details).contains(needle)) return true;
    if (normalizeArabic(location).contains(needle)) return true;
    if (normalizeArabic(publisherName).contains(needle)) return true;
    for (final String trade in services) {
      if (normalizeArabic(trade).contains(needle)) return true;
    }
    return false;
  }

  /// The document as it is written at publish time.
  ///
  /// Deliberately **not** a round trip of every field. [status], [reviewNote],
  /// [reviewedAt], [reviewedBy] and [views] are all owned by somebody other
  /// than the publishing client — the moderator, or the count — and a
  /// non-merging write of this map is what would erase an admin's decision or
  /// reset a view count. `firestore.rules` refused exactly that write, so
  /// leaving them out here was what kept the client and the rules agreeing
  /// about who owns what.
  ///
  /// [status] appears only because creation had to state it, and the rules
  /// pinned the value it might hold on create to `pending`.
  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'title': title,
      'details': details,
      'kind': kind.name,
      'publisherPhone': publisherPhone,
      'publisherName': publisherName,
      'publisherImageUrl': publisherImageUrl,
      'contactPhone': contactPhone,
      'location': location,
      'services': services,
      'price': price,
      'images': images,
      'date': date,
      'expiresAt': expiresAt,
      'status': status.name,
      'isActive': isActive,
    };
  }

  /// Reads a document back.
  ///
  /// [id] comes from the snapshot rather than from the data, because it is the
  /// document's name and is never stored inside it. Every other field goes
  /// through the tolerant helpers in `json_parsing.dart`, so a missing or
  /// wrongly-typed value degrades instead of throwing inside `.map()` and
  /// taking down the whole strip.
  factory SponsoredAd.fromJson(Map<dynamic, dynamic> e, {required String id, List<String?> uploadIds = const <String?>[]}) {
    return SponsoredAd(
      id: id,
      title: asString(e['title']),
      details: asString(e['details']),
      kind: _kindFrom(e['kind']),
      publisherPhone: asString(e['publisherPhone']),
      publisherName: asString(e['publisherName']),
      publisherImageUrl: asString(e['publisherImageUrl']),
      contactPhone: asString(e['contactPhone']),
      location: asString(e['location']),
      services: asList(e['services'])
          .map((dynamic trade) => asString(trade))
          .where((String trade) => trade.isNotEmpty)
          .toList(),
      // Stored as a String but semantically numeric: some documents will hold a
      // number here, exactly as `goods` do. See [price].
      price: asString(e['price']),
      images: asList(e['images'])
          .map((dynamic url) => asString(url))
          .where((String url) => url.isNotEmpty)
          .toList(),
      date: asString(e['date']),
      expiresAt: asString(e['expiresAt']),
      status: _statusFrom(e['status']),
      reviewNote: asString(e['reviewNote']),
      reviewedAt: asString(e['reviewedAt']),
      reviewedBy: asString(e['reviewedBy']),
      // Absent field => running. See [isActive].
      isActive: asBool(e['isActive'], fallback: true),
      uploadIds: uploadIds,
      views: asNum(e['views']).toInt(),
      takenDown: e['takenDown'] == true,
      districtName: asString(e['districtName']).trim(),
      locationUrl: asString(e['locationUrl']).trim(),
    );
  }
}

/// Which ads a listing should show, driven by the selector on the admin panel.
///
/// Modelled on [AskedServiceFilter] rather than invented: same shape, same
/// `matches` contract, so the two selectors behave identically on screen.
enum SponsoredAdFilter {
  /// Everything, whatever its status. What an admin auditing the collection
  /// wants.
  all,

  /// Only ads waiting for a decision. The admin's working queue, and the
  /// default the panel opens on.
  pending,

  /// Only ads that were let through.
  approved,

  /// Only ads that were refused.
  rejected;

  String get label {
    switch (this) {
      case SponsoredAdFilter.all:
        return 'الكل';
      case SponsoredAdFilter.pending:
        return 'قيد المراجعة';
      case SponsoredAdFilter.approved:
        return 'المنشورة';
      case SponsoredAdFilter.rejected:
        return 'المرفوضة';
    }
  }

  /// Whether an ad with [status] belongs in this listing.
  bool matches(SponsoredAdStatus status) {
    switch (this) {
      case SponsoredAdFilter.all:
        return true;
      case SponsoredAdFilter.pending:
        return status == SponsoredAdStatus.pending;
      case SponsoredAdFilter.approved:
        return status == SponsoredAdStatus.approved;
      case SponsoredAdFilter.rejected:
        return status == SponsoredAdStatus.rejected;
    }
  }
}
