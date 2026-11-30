// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../arabic_text.dart';
import 'json_parsing.dart';
import '../projects/project_schema.dart';

/// Which requests a listing should show, driven by the الكل / المفتوحة /
/// المغلقة selector on the asked-services page.
enum AskedServiceFilter {
  /// Everything, open and closed alike.
  all,

  /// Only requests still looking for a contractor. The browsing default.
  open,

  /// Only requests the owner has already closed.
  closed;

  /// Whether a request with [isOpen] belongs in this listing.
  bool matches(bool isOpen) {
    switch (this) {
      case AskedServiceFilter.all:
        return true;
      case AskedServiceFilter.open:
        return isOpen;
      case AskedServiceFilter.closed:
        return !isOpen;
    }
  }

  /// The same question, asked of a document that also carries a [status].
  ///
  /// Every one of these listings is the PUBLIC board, and a project waiting on
  /// an admin — or turned down by one — belongs on none of them. `open` is safe
  /// without this because a pending project is written `isOpen: false`; `all`
  /// and `closed` are not, and «مغلق» is exactly where an unreviewed project
  /// would have surfaced, described as something it is not.
  bool matchesPublicly(bool isOpen, AskedServiceStatus status) =>
      !status.awaitingReview && matches(isOpen);
}

/// Where a request stands in its life: published, being worked, finished, or
/// taken off the market.
///
/// Persisted by `.name`, not by index, so reordering can never relabel
/// documents already written — the same rule every status enum in this app
/// follows.
///
/// The request used to carry only the [AskedService.isOpen] boolean, which
/// could say "accepting offers" and "not accepting offers" and nothing else.
/// The two states that actually matter to the sequence — somebody is hired and
/// working, and the work is finished — were unsayable, so a project's card
/// looked identical the day it was posted and the day it was built.
///
/// * [open] — accepting offers. What every request starts as.
/// * [inProgress] — the customer accepted an offer. Set by the approval write
///   itself, never by hand, and it closes the request to new offers.
/// * [completed] — the customer confirmed the work is done ("تم إنجاز
///   المشروع"), or every stage of the payment plan was paid. This is the state
///   that feeds the contractor's completed-jobs count and unlocks the rating
///   prompt.
/// * [closed] — the owner took the request down without hiring through the app
///   ("تم العثور على مقاول"). Reopenable, exactly as before.
enum AskedServiceStatus {
  /// Waiting on an admin. Where every new project starts.
  ///
  /// A project is free text, photos, a budget and a phone number, published to
  /// every contractor in the Kingdom — the same exposure a property listing
  /// has, and property listings have been reviewed before publication since
  /// they existed. `isOpen` is written `false` alongside it, which is the field
  /// the board's `where` actually reads, so a pending project is off every feed
  /// rather than merely labelled.
  pending,
  open,
  inProgress,
  completed,
  closed,

  /// Turned down, with [AskedService.reviewNote] saying why. The owner edits
  /// and resubmits, which puts it back to [pending].
  rejected;

  String get label {
    switch (this) {
      case AskedServiceStatus.pending:
        return 'قيد المراجعة';
      case AskedServiceStatus.open:
        return 'مفتوح';
      case AskedServiceStatus.inProgress:
        return 'قيد التنفيذ';
      case AskedServiceStatus.completed:
        return 'مكتمل';
      case AskedServiceStatus.closed:
        return 'مغلق';
      case AskedServiceStatus.rejected:
        return 'مرفوض';
    }
  }

  /// Whether the project is on the public board. Exactly [open], and the one
  /// place that answer is written down — `isOpen` is derived from it on every
  /// write so the label and the indexed flag cannot disagree.
  bool get isPublished => this == AskedServiceStatus.open;

  /// Whether an admin still has to look at it.
  bool get awaitingReview =>
      this == AskedServiceStatus.pending || this == AskedServiceStatus.rejected;
}

AskedServiceStatus _statusFrom(dynamic value, {required bool isOpen}) {
  final String raw = value is String ? value.trim() : '';
  for (final AskedServiceStatus status in AskedServiceStatus.values) {
    if (status.name == raw) return status;
  }
  // No status field — every document written before the lifecycle existed —
  // or an unrecognised one from a newer build: fall back to what the boolean
  // has always meant, so the production backlog keeps reading exactly as it
  // did. Never [AskedServiceStatus.pending]: the back catalogue is already
  // published, and reading it as pending would unpublish the whole board on
  // the day this ships.
  return isOpen ? AskedServiceStatus.open : AskedServiceStatus.closed;
}

/// How many site photos one request may carry.
///
/// Six is what the detail page's gallery lays out without becoming a scroll of
/// its own, and it is the number the API enforces (request-routes.ts). It is a ceiling on
/// what somebody can push into a document other people's screens render, not a
/// target — most requests will have one or two.
const int kMaxRequestImages = 6;

/// The chip of a project its customer cancelled after hiring («إلغاء المشروع»; owner, 9 Nov,
/// item 14; 0390): the site's STATUS_LABEL.cancelled, word for word. Its status is `closed`; D9 and
/// D10 (the customer's own reads) and D2 (to the customer, and to the contractor whose hire the cancel
/// ended) say it was cancelled. A stranger, a guest, an applicant who was not hired, a contractor
/// un-hired earlier and every board card are told no such time, so they still read «مغلق».
const String kCancelledProjectLabel = 'ملغي';

class AskedService {
  String customerName, customerImageUrl, customerPhone, serviceDetails, date,location;

  /// Where this request stands. See [AskedServiceStatus].
  ///
  /// Documents written before the lifecycle existed have no `status` field and
  /// derive it from [isOpen], so the whole back catalogue keeps reading as it
  /// always did.
  AskedServiceStatus status;

  /// When the customer confirmed the work was done, as the ISO-ish timestamp
  /// string the rest of this app stores dates in. Empty until [status] is
  /// [AskedServiceStatus.completed].
  String completedAt;

  /// When the customer cancelled this project after hiring («إلغاء المشروع», 0390), as the API
  /// says it; empty for every other project, and on every read that is not a party's to the cancel:
  /// D9 and D10 (the customer's) and D2 (the customer, and the contractor whose hire the cancel
  /// ended) carry it; a board card and everybody else's read of the project do not.
  /// A cancelled project is `closed` for good: no reopen, and both sides may rate.
  String cancelledAt;

  /// Why an admin turned this project down, in their words.
  ///
  /// Shown to the owner and to nobody else — a rejected project is not on the
  /// board, so there is no one else to show it to. Cleared when the owner
  /// resubmits: a reason left standing beside a corrected project is a note
  /// about a version that no longer exists.
  String reviewNote;

  /// 0511 (M9): on a MODERATOR's queue card of a project that REPLACES a refused or taken-down one, what that refusal said ('' when it
  /// carried no reason) — read through the link, since the old project is deleted and in no tab; null for every other project.
  /// Never written by [toJson].
  final String? previousRefusal;

  /// TAKEDOWN READ-ONLY: hidden after a report's review and served only to its owner, on their own list (0384) and, since 0511, by
  /// D10 (its detail), so the form can open prefilled. It is READ-ONLY: no offers, no delete, no close, no cancel — the one write its
  /// owner has on it is «عدّل وأعد الإرسال», which replaces it with a new project. Mutable only so a read again can mark a project
  /// taken down while its page is open ([UsersCubit.refreshMyProjectState]).
  bool takenDown;

  /// MOD-CANCEL (MC-APP-PROJECT; D9 and D10, the customer's OWN reads): a moderator's takedown CANCELLED this project, its offers and its
  /// visits, rather than only hiding it. Such a row is `closed` with [cancelledAt] set and [takenDown] true, so [isCancelled] is true and
  /// the row says plain [kCancelledProjectLabel], never «أُخفي بعد مراجعة بلاغ» (a review-door cancel has no report): see
  /// [takenDownByReport]. `true` only when the server says `true`: absent (a server before MC-S1, a board card) reads false and draws what
  /// the row drew before. Never written by [toJson].
  bool cancelledByModerator;

  /// MOD-CANCEL (MC-APP-PROJECT; D9 and D10): the server's own answer to «may the owner replace this project» (`request_replace_refusal(id) IS
  /// NULL`: refused, taken down, and not hired). [ownerMayEdit] asks it ONLY for a cancelled row, which today's rule refuses outright, so
  /// an absent field (read false) changes nothing a row draws now. Never written by [toJson].
  bool replaceable;

  /// When the decision was taken, as the same ISO-ish stamp everything else
  /// here uses. Empty until a decision exists.
  String reviewedAt;

  /// Whether the request is still accepting contractors.
  ///
  /// Now derived from [status]: only an [AskedServiceStatus.open] request takes
  /// offers — an in-progress or completed project is not on the market any more
  /// than a closed one. Kept as a property (with a setter) because the open /
  /// closed vocabulary is what the feed filters, the cards and every older
  /// document speak.
  bool get isOpen => status.isPublished;

  /// What to show for this request's city.
  ///
  /// A request written before the field existed, or by a client whose account
  /// had no city, stores an empty [location]. Saying so is the honest
  /// rendering: the request genuinely is not filed under any city, and naming
  /// one promises a filter match that cannot happen.
  String get locationLabel {
    final String city = location.trim();
    return city.isEmpty ? 'مدينة غير محددة' : city;
  }

  /// Flipping the boolean is the legacy مفتوح/مغلق toggle: reopening makes the
  /// request [AskedServiceStatus.open], closing makes it
  /// [AskedServiceStatus.closed]. Lifecycle transitions (hired, finished) set
  /// [status] directly and never come through here.
  set isOpen(bool value) {
    // A project the queue has not passed cannot be opened by its owner
    // flipping a switch. D5 refuses that write anyway (409 `not_toggleable`); refusing
    // it here is the same rule said early enough for the UI to stay honest.
    if (value && status.awaitingReview) return;
    status = value ? AskedServiceStatus.open : AskedServiceStatus.closed;
  }

  /// How many contractors have applied.
  ///
  /// The server's maintained counter, served on the request
  /// (`applicationsCount`), so the owner's card shows a count without a count
  /// per card. (The Firebase build kept it with `FieldValue.increment`.)
  /// Absent reads as 0.
  int applicationsCount;

  /// How many of this project's offers still wait for the customer's decision (0513's `pendingOffersCount`, D9 and D10 only:
  /// the customer's OWN reads). `applicationsCount` counts every quote ever filed, a withdrawn, a refused and a passed-over one
  /// too, so it only grows; this is what «N عروض بانتظار قرارك» says. Null where the server did not send it (an older server,
  /// the board's rows, a project a takedown hid); [offersWaiting] is what the card reads. Read
  /// by `fromJson` and written by [toJson] only when there is one.
  int? pendingOffersCount;

  /// The offers waiting for the owner's decision, as «مشاريعي» says it («N عروض بانتظار قرارك»): the server's own count
  /// ([pendingOffersCount]), which a withdrawn, refused or passed-over offer leaves; and, only where the server sent none (an
  /// older answer: null), the count of every offer ever filed, which is all such a read knows ([applicationsCount]). A server
  /// that says 0 is believed: it is not a missing number.
  int get offersWaiting => pendingOffersCount ?? applicationsCount;

  /// How many distinct signed-in users have opened this request.
  ///
  /// Counted going forward only — rows that predate the count read as 0 and
  /// are never backfilled. Deduplicated per user in `shared_preferences`, and
  /// counted by the server (D8, `RequestsApi.recordView`), which keys it by the
  /// account, so it costs at most one write per user per request, ever.
  int views;

  /// The trades this project needs, drawn from `jobs` in `data.dart`.
  ///
  /// This is what turns the contractor's tab from "every request in the
  /// Kingdom" into a work feed: a كهربائي and a مقاول عام were reading the same
  /// undifferentiated list, so most of what either of them scrolled past was
  /// work they do not do.
  ///
  /// **An empty list means uncategorised, and uncategorised requests stay
  /// visible to everyone.** Every request posted before this field existed has
  /// none, and dropping them out of the matched feed would silently delete the
  /// back catalogue from the only screen contractors use. See
  /// [matchesServices].
  List<String> services;

  /// The budget the customer is working to, in Saudi riyals.
  ///
  /// `0` on either bound means "not stated", which is the honest default — a
  /// customer who has not priced the job should not be made to invent a number
  /// to publish, and a fictional budget is worse than none. Legacy documents
  /// read as unstated.
  ///
  /// Stated as a range rather than a single figure because a range is what a
  /// customer actually holds in their head.
  num budgetMin;
  num budgetMax;

  /// Photographs of the site the work is wanted on.
  ///
  /// This was the one thing a customer could not say. A request is a paragraph
  /// of Arabic — "ترميم حمام" — and a contractor reading it has no way to see
  /// the state of the tiling, the run of the pipework, or how much of it is
  /// still standing. So they do one of two things, and both cost somebody a
  /// week: they quote a number they invented, or they answer "السعر بعد
  /// المعاينة" and the offer arrives with no price on it at all.
  ///
  /// That second case is not an edge case. [ServiceApplication.price] treats
  /// `0` as a first-class value meaning exactly that, `QuoteSummaryBar` counts
  /// those offers separately because they cannot be ranked, and the payment
  /// plan seeded from an accepted one has no figure to start from. Every one of
  /// those is downstream of the same missing fact.
  ///
  /// Full-size download URLs from [Storage.uploadImage], so each carries the
  /// resolution ladder and `RemoteImage` pulls a thumbnail for the card and the
  /// full photo only in the viewer.
  ///
  /// **Optional, and empty on every request written before this shipped.** A
  /// customer standing in an office describing a plot they have not been to yet
  /// still has a real request to post; requiring a photo would turn "I cannot
  /// take one right now" into "I cannot use the app".
  List<String> images;

  /// Photographs of work **somebody else** has already done, which the customer
  /// is pointing at and saying "like this".
  ///
  /// Deliberately a separate field from [images] rather than more entries in
  /// it, because the two say opposite things and a contractor reading them has
  /// to be able to tell which is which: [images] is the state of the site as it
  /// is now, these are the target. Merging them would produce a gallery where a
  /// photo of a stripped bathroom and a photo of a finished one sit side by
  /// side with nothing to distinguish them, which is worse than having neither.
  ///
  /// Filled from a دفتر أفكار — see [Ideabook.referenceImages]. The URLs point
  /// at contractors' own portfolio uploads, which are public by the same
  /// `storage.rules` that make every other photo in this app readable, so
  /// referencing them costs no upload and no copy.
  ///
  /// **Optional, and empty on every request written before this shipped.**
  /// Capped at [kMaxRequestImages] for the same reason [images] is: it is a
  /// ceiling on what somebody can push into a document other people's screens
  /// render.
  List<String> inspirationImages;

  /// The customer's own claim that this cannot wait — a burst pipe, not a
  /// villa planned for next year. A claim, not a verified fact: it costs the
  /// customer credibility with every contractor who opens it, which is the
  /// only honest enforcement a marketplace has for urgency.
  ///
  /// **Optional, and absent on every request written before this shipped.**
  bool isUrgent;

  /// A maps link to the site, or `''`. Distance is half of pricing, and until
  /// this field contractors had to ask for it in chat on every single job.
  ///
  /// Stored as pasted but **rendered only after [mapsUrlOrEmpty]** — this
  /// document is writable by anyone, and the field is a link other people's
  /// screens offer to open, so anything that is not a known maps host is
  /// treated as absent.
  String locationUrl;

  /// Which kind of project this is — a key from `kProjectTypes`, or `''` on
  /// every request written before the catalogue existed.
  ///
  /// Top-level rather than in [specs] because both front ends must know *which
  /// questions were asked* before they can render the stored answers, and
  /// reading that out of the map would make the composition rule depend on data
  /// inside the thing it composes. It is also the equality key a board facet
  /// would filter on.
  String projectType;

  /// What the contract covers — a [ProjectScope] name, or `''` when unstated.
  ///
  /// The second axis. عظم بالمواد and مصنعي are the same physical work under
  /// two different contracts, and until this field nothing on the document
  /// recorded which was meant, so two offers against one request could be
  /// priced on different assumptions and still look comparable.
  String contractScope;

  /// The answers to this project's catalogue questions, keyed by
  /// [SpecField.key].
  ///
  /// Flat, and bounded to [kMaxProjectSpecEntries] by the API (`maxProperties`,
  /// request-routes.ts), which counts top-level entries only. Deep validation is
  /// [validateProjectSpecs]'s job and the contractor's.
  ///
  /// Empty on every request written before this shipped, which is honest: those
  /// requests genuinely answered none of it.
  Map<String, dynamic> specs;

  /// The API's own address for this project (H4g-2): its uuid, `''` on a row
  /// that names none. Read by `fromJson`, never written by [toJson].
  String apiId;

  /// The chat the project's close is asked in (A-a; the owner, 19 Nov 2026: «تم إنجاز المشروع» sends the close request the
  /// contractor accepts): the customer's own read of the project (D10's `hireChatId`) names it while a hire stands; `''` until
  /// that read, on every other read, and while the pair has no chat about the project. Read by `fromJson`, never written by
  /// [toJson].
  String hireChatId;

  /// Whether [other] is this same project, held in another list: by its
  /// address on the API. `(customerPhone, date)` was Firestore's key, and on the
  /// API two requests posted in one transaction share both — accepting a quote
  /// on one drew the other, a rejected request, «قيد التنفيذ» (rev22, API-ONLY
  /// O-4). Phone and date only for two rows that name no address.
  bool isSameRequest(AskedService other) => apiId.isNotEmpty || other.apiId.isNotEmpty
      ? apiId == other.apiId
      : customerPhone == other.customerPhone && date == other.date;

  /// What D4 takes that the form does not show (H4g-2): the district and the
  /// pin another front end may have set. Carried through an edit unchanged so
  /// a save from the phone cannot wipe them; null where none is set, never
  /// written.
  int? districtId;

  /// [districtId]'s name, as the catalogue spells it, for the card's place line («الرياض، الملقا»); '' where the row
  /// names no district or the catalogue does not know it. Never written by [toJson]: D4 takes the id.
  String districtName;

  /// The project's first SITE photo, as the board card carries it (D1's `coverPhoto`), for the card's small picture
  /// beside the description (the owner, 15 Nov 2026: a real photo on the card, «yes is should», and of three
  /// placements, «A»). '' where the row carries none, and on a project's own read, whose [images] ARE the photos.
  /// Never written by [toJson].
  String coverPhoto;

  /// «موعد البدء» as the board card carries it (D1's `startWindow`: one of the catalogue's own choices, never the
  /// customer's words), drawn in the card's line of counts. '' where the row carries none. Never written by [toJson]:
  /// D4 takes `specs`.
  String startWindow;
  double? lat;
  double? lng;

  /// The upload behind each of [images] and [inspirationImages], by position
  /// (H4g-2): null where the migration carried an address alone. Never written
  /// by [toJson].
  List<String?> siteUploadIds;
  List<String?> inspirationUploadIds;

  /// How many SITE photographs the project carries — its [images], not its inspiration pictures —
  /// where the row carries a count and not the photos: the API's board card (D1, which counts
  /// `kind = 'site'`, the number a project's page counts). 0 on a project's page, where [images]
  /// IS the photos; read [photoTotal]. At most [kMaxRequestImages], like [images]. Never written
  /// by [toJson].
  int photoCount;

  /// The poster's first name as the API publishes it, and nothing else of them (0318; the owner,
  /// 29 September 2026): the first word of the account name, or '' when it is not one. The card and
  /// the project page head a row with it ([heading]). Never written by [toJson].
  String posterFirstName;

  /// Whether the caller who read this project blocked its customer — D2's
  /// `customerBlockedByCaller`, answered only to a caller who signs the request (W-8g). The row
  /// names no customer, so this is how a page that lists projects by bookmark (the saved page)
  /// leaves a blocked customer's out. False for a guest, and from a server older than W-8g. Never
  /// written by [toJson].
  bool customerBlockedByCaller;

  /// G2 (0382; the owner, 6 Nov: shown to everyone): the stars contractors gave this project's
  /// customer AS A CUSTOMER — D2's `posterRating`. Null where D2 did not answer (a board card, a
  /// server before 0382). The two numbers and nothing else of the customer. Never written by
  /// [toJson].
  PosterRating? posterRating;

  /// G2's list (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"): the newest of
  /// those ratings, each its stars, comment and the customer's own reply, and where the list
  /// continues — D2's `posterReviews`. Never who wrote them. Null where D2 did not answer (a board
  /// card, a server before 0391). Never written by [toJson].
  PosterReviewsPage? posterReviews;

  AskedService({
    required this.customerName,
    required this.customerImageUrl,
    required this.customerPhone,
    required this.serviceDetails,
    required this.date,
    required this.location,
    bool isOpen = true,
    AskedServiceStatus? status,
    this.completedAt = '',
    this.cancelledAt = '',
    this.reviewNote = '',
    this.previousRefusal,
    this.reviewedAt = '',
    this.takenDown = false,
    this.cancelledByModerator = false,
    this.replaceable = false,
    this.applicationsCount = 0,
    this.pendingOffersCount,
    this.views = 0,
    List<String>? services,
    this.budgetMin = 0,
    this.budgetMax = 0,
    List<String>? images,
    List<String>? inspirationImages,
    this.isUrgent = false,
    this.locationUrl = '',
    this.projectType = '',
    this.contractScope = '',
    Map<String, dynamic>? specs,
    this.apiId = '',
    this.hireChatId = '',
    this.districtId,
    this.districtName = '',
    this.coverPhoto = '',
    this.startWindow = '',
    this.lat,
    this.lng,
    List<String?>? siteUploadIds,
    List<String?>? inspirationUploadIds,
    this.photoCount = 0,
    this.posterFirstName = '',
    this.customerBlockedByCaller = false,
    this.posterRating,
    this.posterReviews,
  })  : status = status ??
            (isOpen ? AskedServiceStatus.open : AskedServiceStatus.closed),
        // Cut where the photo lists are cut, so the two stay paired by position.
        siteUploadIds = <String?>[
          ...(siteUploadIds ?? const <String?>[]).take(kMaxRequestImages),
        ],
        inspirationUploadIds = <String?>[
          ...(inspirationUploadIds ?? const <String?>[]).take(kMaxRequestImages),
        ],
        services = services ?? <String>[],
        // Capped in the constructor rather than only at the picker, so no
        // construction path — an edit, a test, a legacy document — can produce
        // a request carrying more photos than the UI is built to lay out.
        images = <String>[
          ...(images ?? const <String>[]).take(kMaxRequestImages),
        ],
        // Capped in the constructor for the same reason `images` is: no
        // construction path — an edit, a test, a legacy document — may produce
        // a request carrying more photos than the UI lays out.
        inspirationImages = <String>[
          ...(inspirationImages ?? const <String>[]).take(kMaxRequestImages),
        ],
        // Capped here for the same reason the photo lists are: no construction
        // path — an edit, a test, a document written by anyone at all — may
        // produce a request whose specs the rules will refuse at submit.
        specs = _boundedSpecs(specs);

  bool get isInProgress => status == AskedServiceStatus.inProgress;
  bool get isCompleted => status == AskedServiceStatus.completed;

  /// Closed by the customer's «إلغاء المشروع» (0390): `closed` with [cancelledAt] set.
  bool get isCancelled => status == AskedServiceStatus.closed && cancelledAt.isNotEmpty;

  /// The status as a chip says it: [kCancelledProjectLabel] for a cancelled project, else the
  /// status's own word.
  String get statusLabel => isCancelled ? kCancelledProjectLabel : status.label;

  /// This request's catalogue entry, or null when it names a type this build
  /// does not know — a request written by a newer build, and every request
  /// written before the catalogue existed.
  ProjectTypeSpec? get spec => projectTypeSpec(projectType);

  /// The contract this request is asking for, degrading to the scope whose
  /// questions are the superset so an unrecognised value never hides answers
  /// that were actually given.
  ProjectScope get scope => projectScopeFrom(contractScope);

  /// Whether this request was posted through the catalogue at all.
  ///
  /// False for the whole back catalogue, which is the honest reading: those
  /// requests are a paragraph and a city, and a contractor opening one still
  /// has to phone.
  bool get hasBrief => spec != null;

  /// Whether there is anything to show in the gallery.
  bool get hasImages => images.isNotEmpty;

  /// The heading a project is shown under where its customer is not (H5-0b): the API sends no
  /// customer, so its board and its page name the job, not the person — the trades it was filed
  /// under, else «طلب مشروع», the website's rule for the same page.
  String get publicHeading => services.isNotEmpty ? services.join(' · ') : 'طلب مشروع';

  /// What heads the card and the project page: the customer's name where the row carries one (the
  /// moderators' queue); else the poster's first name (0318), and the job itself where there is
  /// none to show.
  String get heading => customerName.isNotEmpty
      ? customerName
      : posterFirstName.isNotEmpty ? posterFirstName : publicHeading;

  /// The photographs this project has, whichever way the row says it: the photos themselves, or —
  /// on the API's board card, which carries a count — that count.
  int get photoTotal => images.isNotEmpty ? images.length : photoCount;

  /// Whether the customer attached reference photos of the look they want.
  bool get hasInspiration => inspirationImages.isNotEmpty;

  /// Whether a budget was stated at all.
  bool get hasBudget => budgetMin > 0 || budgetMax > 0;

  /// Whether the site's place is known: a pin on the map (the form's only way since 10 Nov 2026, when the pasted
  /// link was taken out of it), or a usable link an older request carries. The link runs the same gate the
  /// renderer does, so a request carrying a rejected URL reads as having none.
  bool get hasSiteLocation => (lat != null && lng != null) || mapsUrlOrEmpty(locationUrl).isNotEmpty;

  /// [raw] when it is a link this app is willing to open, `''` otherwise.
  ///
  /// The whitelist is maps hosts only. The field exists so a contractor can
  /// judge distance; a general URL field on a world-writable document is a
  /// phishing surface, and "لا يمكن فتح هذا الرابط" is a better failure than
  /// opening one.
  static String mapsUrlOrEmpty(String raw) {
    final String trimmed = raw.trim();
    if (trimmed.isEmpty || trimmed.length > 500) return '';
    final Uri? uri = Uri.tryParse(trimmed);
    if (uri == null || (uri.scheme != 'https' && uri.scheme != 'http')) {
      return '';
    }
    final String host = uri.host.toLowerCase();
    const Set<String> mapsHosts = <String>{
      'maps.google.com',
      'maps.app.goo.gl',
      'maps.apple.com',
      'goo.gl',
    };
    final bool allowed = mapsHosts.contains(host) ||
        ((host == 'google.com' || host == 'www.google.com') &&
            uri.path.startsWith('/maps'));
    if (!allowed) return '';
    // goo.gl serves far more than maps; only its maps short links pass.
    if (host == 'goo.gl' && !uri.path.startsWith('/maps')) return '';
    return trimmed;
  }

  /// Whether [amount] falls inside the stated budget.
  ///
  /// An unstated bound does not constrain: a customer who wrote only a ceiling
  /// is saying "no more than this", not "exactly this". Returns `false` when no
  /// budget was stated at all — there is nothing to be within.
  bool budgetCovers(num amount) {
    if (!hasBudget || amount <= 0) return false;
    if (budgetMin > 0 && amount < budgetMin) return false;
    if (budgetMax > 0 && amount > budgetMax) return false;
    return true;
  }

  /// Whether this request matches a free-text [query].
  ///
  /// Runs over the details, the city and the trades — the three things somebody
  /// would actually type — through `normalizeArabic`, so "كهربايي" finds
  /// "كهربائي" and "صيانه" finds "صيانة". Raw string comparison fails almost
  /// every real Arabic query, which is why the app already folds text for the
  /// contractor directory.
  ///
  /// An empty query matches everything, so a cleared search box restores the
  /// feed rather than emptying it.
  ///
  /// Deliberately client-side over pages already fetched: the API's board (D1)
  /// takes no text query, as Firestore had no substring search.
  /// Searching what has been paged in is honest about that: it narrows the list
  /// in front of you, and scrolling loads more to search.
  bool matchesQuery(String query) {
    final String needle = normalizeArabic(query.trim());
    if (needle.isEmpty) return true;

    if (normalizeArabic(serviceDetails).contains(needle)) return true;
    if (normalizeArabic(location).contains(needle)) return true;
    for (final String trade in services) {
      if (normalizeArabic(trade).contains(needle)) return true;
    }
    return false;
  }

  /// Whether this request should appear to a contractor offering [offered].
  ///
  /// Uncategorised requests match everyone. That is the whole reason the
  /// matched feed is safe to turn on by default: the back catalogue, and any
  /// request whose customer skipped the picker, keeps reaching contractors
  /// instead of disappearing into a category nobody selected.
  bool matchesServices(Iterable<String> offered) {
    if (services.isEmpty) return true;
    for (final String mine in offered) {
      // Compared trimmed: `jobs` has at least one entry with a leading space
      // (' نقل عفش'), and a raw comparison silently never matches it.
      final String needle = mine.trim();
      for (final String needed in services) {
        if (needed.trim() == needle) return true;
      }
    }
    return false;
  }

  Map<String,dynamic> toJson() {
    return {
      'customerName': customerName,
      'customerImageUrl': customerImageUrl,
      'customerPhone': customerPhone,
      'serviceDetails': serviceDetails,
      'date': date,
      'location': location,
      // Both spellings of the same fact go on the wire: `status` is what this
      // build reads, `isOpen` is what every build before the lifecycle — and
      // every feed filter — reads. Written together so they cannot disagree.
      'isOpen': isOpen,
      'status': status.name,
      'completedAt': completedAt,
      'reviewNote': reviewNote,
      'reviewedAt': reviewedAt,
      'applicationsCount': applicationsCount,
      if (pendingOffersCount != null) 'pendingOffersCount': pendingOffersCount,
      'views': views,
      'services': services,
      'budgetMin': budgetMin,
      'budgetMax': budgetMax,
      'images': images,
      'inspirationImages': inspirationImages,
      'isUrgent': isUrgent,
      'locationUrl': locationUrl,
      'projectType': projectType,
      'contractScope': contractScope,
      'specs': specs,
    };
  }

  factory AskedService.fromJson(Map e) {
    return AskedService(
      customerName: asString(e['customerName']),
      customerImageUrl: asString(e['customerImageUrl']),
      customerPhone: asString(e['customerPhone']),
      serviceDetails: asString(e['serviceDetails']),
      date: asString(e['date']),
      // Kept exactly as stored, empty included. This used to fall back to
      // 'الرياض', which meant a request with no city *rendered* as Riyadh
      // while no Riyadh filter could ever return it — and the fabricated
      // value did not stay on screen: it was copied onto the contractor's
      // offer as `projectLocation` and into the 'مشروع مطابق في الرياض'
      // push, so a city nobody picked became durable in a second document.
      // Render it through [locationLabel].
      location: asString(e['location']),
      // Absent field => open. See [isOpen].
      isOpen: asBool(e['isOpen'], fallback: true),
      // Absent on every document written before the lifecycle: derived from
      // the boolean above inside `_statusFrom`.
      status: _statusFrom(e['status'],
          isOpen: asBool(e['isOpen'], fallback: true)),
      completedAt: asString(e['completedAt']),
      cancelledAt: asString(e['cancelledAt']),
      reviewNote: asString(e['reviewNote']),
      previousRefusal: e['previousRefusal'] is String ? e['previousRefusal'] as String : null,
      reviewedAt: asString(e['reviewedAt']),
      takenDown: e['takenDown'] == true,
      cancelledByModerator: e['cancelledByModerator'] == true,
      replaceable: e['replaceable'] == true,
      applicationsCount: asNum(e['applicationsCount']).toInt(),
      pendingOffersCount: e['pendingOffersCount'] is num && (e['pendingOffersCount'] as num).isFinite && (e['pendingOffersCount'] as num) >= 0
          ? (e['pendingOffersCount'] as num).toInt()
          : null,
      views: asNum(e['views']).toInt(),
      // Anything that is not a non-empty string is dropped rather than
      // stringified: a stray number in this array would render as a trade chip
      // reading '3' and would never match a contractor.
      services: <String>[
        for (final dynamic raw in asList(e['services']))
          if (raw is String && raw.trim().isNotEmpty) raw.trim(),
      ],
      // Negatives are treated as unstated. They cannot be typed in the form,
      // and a migrated Firestore document was writable by anyone, so a budget
      // of -1 must not become a range the UI renders.
      budgetMin: _budget(e['budgetMin']),
      budgetMax: _budget(e['budgetMax']),
      // Same treatment as `services`: anything that is not a usable URL string
      // is dropped rather than kept, because every element here is handed
      // straight to an image loader on somebody else's screen.
      images: <String>[
        for (final dynamic raw in asList(e['images']))
          if (raw is String && raw.trim().isNotEmpty) raw.trim(),
      ],
      // Same treatment again, and for the same reason.
      inspirationImages: <String>[
        for (final dynamic raw in asList(e['inspirationImages']))
          if (raw is String && raw.trim().isNotEmpty) raw.trim(),
      ],
      isUrgent: asBool(e['isUrgent'], fallback: false),
      // Gated on the way in as well as at render, so nothing downstream can
      // forget: a URL that is not a known maps host never enters the model.
      locationUrl: mapsUrlOrEmpty(asString(e['locationUrl'])),
      // Unknown keys are kept, not dropped: a request written by a newer
      // build must survive a round trip through an older one rather than
      // losing the answers that build could not render.
      projectType: asString(e['projectType']).trim(),
      contractScope: asString(e['contractScope']).trim(),
      specs: _specsFrom(e['specs']),
      // The API's own fields (H4g-2): where a row has none, each reads as '',
      // null, and no uploads.
      apiId: asString(e['apiId']),
      hireChatId: asString(e['hireChatId']),
      districtId: e['districtId'] is num ? (e['districtId'] as num).toInt() : null,
      districtName: asString(e['districtName']).trim(),
      coverPhoto: asString(e['coverPhoto']).trim(),
      startWindow: asString(e['startWindow']).trim(),
      lat: e['lat'] is num ? (e['lat'] as num).toDouble() : null,
      lng: e['lng'] is num ? (e['lng'] as num).toDouble() : null,
      siteUploadIds: _uploadIdsFrom(e['siteUploadIds']),
      inspirationUploadIds: _uploadIdsFrom(e['inspirationUploadIds']),
      // The public reads' (H5-0b): 0 where a row carries none.
      photoCount: e['photoCount'] is num ? (e['photoCount'] as num).toInt().clamp(0, kMaxRequestImages) : 0,
      posterFirstName: asString(e['posterFirstName']),
      customerBlockedByCaller: e['customerBlockedByCaller'] == true,
      posterRating: PosterRating.fromJson(e['posterRating']),
      posterReviews: PosterReviewsPage.fromJson(e['posterReviews']),
    );
  }
}

/// D2's `posterRating` (0382): the average, null when unrated, and how many ratings it is of.
class PosterRating {
  const PosterRating({required this.average, required this.count});

  final double? average;
  final int count;

  /// Null for anything that is not D2's object: a missing field is a server that sends none.
  static PosterRating? fromJson(Object? raw) {
    if (raw is! Map) return null;
    final Object? average = raw['average'];
    final Object? count = raw['count'];
    return PosterRating(
      average: average is num ? average.toDouble() : null,
      count: count is num ? count.toInt() : 0,
    );
  }

  /// A customer with stars to show: a new one is not a bad one, and has none. (Its words went with the project page's pill,
  /// which drew «3 تقييم»: the ratings audit, 16 Nov 2026.)
  bool get rated {
    final double? a = average;
    return a != null && a > 0;
  }
}

/// One of a customer's ratings as a customer (G2, 0391): the stars, the comment, the customer's
/// reply, and when each was written — and nothing of who wrote it, which the server never sends.
class PosterReview {
  const PosterReview({required this.rate, this.body = '', this.reply = '', this.repliedAt = '', this.writtenAt = ''});

  final double rate;
  final String body;
  final String reply;
  final String repliedAt;

  /// When it was written, ISO, as the server stamped it.
  final String writtenAt;
}

/// D2's `posterReviews`, and each page of G2's list after it: the ratings newest first, and the
/// cursor to the rest — null at the end of the list.
class PosterReviewsPage {
  const PosterReviewsPage({required this.items, this.nextCursor});

  final List<PosterReview> items;
  final String? nextCursor;

  /// Null for anything that is not the server's object: a missing field is a server that sends
  /// none. An item that is not an object is skipped; a cursor that is not a string ends the list.
  static PosterReviewsPage? fromJson(Object? raw) {
    if (raw is! Map) return null;
    final Object? items = raw['items'];
    final Object? next = raw['nextCursor'];
    return PosterReviewsPage(
      items: <PosterReview>[
        for (final Object? m in items is List ? items : const <Object?>[])
          if (m is Map)
            PosterReview(
              rate: m['rate'] is num ? (m['rate'] as num).toDouble() : 0,
              body: asString(m['body']).trim(),
              reply: asString(m['reply']).trim(),
              repliedAt: asString(m['repliedAt']),
              writtenAt: asString(m['writtenAt']),
            ),
      ],
      nextCursor: next is String && next.isNotEmpty ? next : null,
    );
  }
}

/// The uploads behind a gallery as an owner read carries them: a string per
/// photograph, or null where there is none. Anything else is no upload.
List<String?> _uploadIdsFrom(dynamic value) => value is List
    ? <String?>[for (final dynamic raw in value) raw is String && raw.isNotEmpty ? raw : null]
    : const <String?>[];

/// A budget bound as the app will trust it: finite, non-negative, and capped.
///
/// The ceiling matches `kMaxQuotePrice` on the offer side, so a budget and the
/// quotes compared against it cannot live on different scales.
/// The stored `specs`, as the app will trust it.
///
/// Anything that is not a map reads as no answers at all — this document is
/// writable by any signed-in user, and a list where a map belongs would
/// otherwise reach `specs[field.key]` and throw on somebody else's screen.
/// Null values are dropped rather than kept: a cleared answer is an absent one,
/// and keeping the null would spend an entry against the rules' ceiling.
Map<String, dynamic> _specsFrom(dynamic value) {
  if (value is! Map) return <String, dynamic>{};
  return _boundedSpecs(<String, dynamic>{
    for (final MapEntry<dynamic, dynamic> entry in value.entries)
      if (entry.key is String && entry.value != null)
        entry.key as String: entry.value,
  });
}

/// [specs] truncated to what the API will store (`maxProperties`, request-routes.ts).
Map<String, dynamic> _boundedSpecs(Map<String, dynamic>? specs) {
  final Map<String, dynamic> given = specs ?? const <String, dynamic>{};
  if (given.length <= kMaxProjectSpecEntries) {
    return <String, dynamic>{...given};
  }
  return <String, dynamic>{
    for (final MapEntry<String, dynamic> e
        in given.entries.take(kMaxProjectSpecEntries))
      e.key: e.value,
  };
}

num _budget(dynamic value) {
  final num parsed = asNum(value);
  if (parsed <= 0) return 0;
  return parsed > 100000000 ? 100000000 : parsed;
}
