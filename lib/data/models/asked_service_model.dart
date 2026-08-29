import '../arabic_text.dart';
import 'json_parsing.dart';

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
}

/// How many site photos one request may carry.
///
/// Six is what the detail page's gallery lays out without becoming a scroll of
/// its own, and it is the number `firestore.rules` enforces. It is a ceiling on
/// what somebody can push into a document other people's screens render, not a
/// target — most requests will have one or two.
const int kMaxRequestImages = 6;

class AskedService {
  String customerName, customerImageUrl, customerPhone, serviceDetails, date,location;

  /// Whether the request is still accepting contractors.
  ///
  /// The owner of the request closes it once they have hired somebody
  /// ("تم العثور على مقاول") so contractors stop calling them, and can reopen it
  /// again later.
  ///
  /// Defaults to `true` when the field is absent. Every `askedServices`
  /// document written before this feature shipped has no `isOpen` key at all,
  /// and those requests must keep reading as open rather than silently
  /// disappearing from the list.
  bool isOpen;

  /// How many contractors have applied.
  ///
  /// Denormalised onto the request document and maintained with
  /// `FieldValue.increment`, so the owner's card can show a count without a
  /// `count()` aggregation or a subcollection read per card. Legacy documents
  /// have no field and read as 0.
  int applicationsCount;

  /// How many distinct signed-in users have opened this request.
  ///
  /// Counted going forward only — documents that predate the field read as 0
  /// and are never backfilled. Deduplicated per user in `shared_preferences`
  /// and incremented with `FieldValue.increment`, so it costs at most one write
  /// per user per request, ever.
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
  /// Stated as a range rather than a single figure because that is what the
  /// build-cost estimator produces, and because a range is what a customer
  /// actually holds in their head.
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

  AskedService({
    required this.customerName,
    required this.customerImageUrl,
    required this.customerPhone,
    required this.serviceDetails,
    required this.date,
    required this.location,
    this.isOpen = true,
    this.applicationsCount = 0,
    this.views = 0,
    List<String>? services,
    this.budgetMin = 0,
    this.budgetMax = 0,
    List<String>? images,
    List<String>? inspirationImages,
  })  : services = services ?? <String>[],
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
        ];

  /// Whether there is anything to show in the gallery.
  bool get hasImages => images.isNotEmpty;

  /// Whether the customer attached reference photos of the look they want.
  bool get hasInspiration => inspirationImages.isNotEmpty;

  /// Whether a budget was stated at all.
  bool get hasBudget => budgetMin > 0 || budgetMax > 0;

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
  /// Deliberately client-side over pages already fetched. Firestore has no
  /// substring search, and the alternatives — a third-party index, or reading
  /// every request to filter — are both far outside this project's read budget.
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
      'isOpen': isOpen,
      'applicationsCount': applicationsCount,
      'views': views,
      'services': services,
      'budgetMin': budgetMin,
      'budgetMax': budgetMax,
      'images': images,
      'inspirationImages': inspirationImages,
    };
  }

  factory AskedService.fromJson(Map e) {
    return AskedService(
      customerName: asString(e['customerName']),
      customerImageUrl: asString(e['customerImageUrl']),
      customerPhone: asString(e['customerPhone']),
      serviceDetails: asString(e['serviceDetails']),
      date: asString(e['date']),
      location: asNonEmptyString(e['location'], fallback: 'الرياض'),
      // Absent field => open. See [isOpen].
      isOpen: asBool(e['isOpen'], fallback: true),
      applicationsCount: asNum(e['applicationsCount']).toInt(),
      views: asNum(e['views']).toInt(),
      // Anything that is not a non-empty string is dropped rather than
      // stringified: a stray number in this array would render as a trade chip
      // reading '3' and would never match a contractor.
      services: <String>[
        for (final dynamic raw in asList(e['services']))
          if (raw is String && raw.trim().isNotEmpty) raw.trim(),
      ],
      // Negatives are treated as unstated. They cannot be typed in the form,
      // but this app has no Firebase Auth and every document is writable by
      // anyone, so a budget of -1 must not become a range the UI renders.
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
    );
  }
}

/// A budget bound as the app will trust it: finite, non-negative, and capped.
///
/// The ceiling matches `kMaxQuotePrice` on the offer side, so a budget and the
/// quotes compared against it cannot live on different scales.
num _budget(dynamic value) {
  final num parsed = asNum(value);
  if (parsed <= 0) return 0;
  return parsed > 100000000 ? 100000000 : parsed;
}
