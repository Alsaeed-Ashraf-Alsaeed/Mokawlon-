// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../places.dart';
import '../marketplace/listing_schema.dart';
// Every word a good says about how it is offered, and the number formats (goods plan B2); it reads this file's enums back, which Dart allows.
// The grouped thousands of pathwalk item 29 («2,990 ريال / طن», the data layer's own `groupDigits`) are `listingMoney` there.
import '../marketplace/listing_words.dart';
import 'json_parsing.dart';
import 'ratings_summary_model.dart';

// One thing offered in سوق المواد والمعدات.
//
// Replaces [GoodModel], which stored ten fields, one image, and a single
// boolean called `wasLargeEquipment` for its entire taxonomy — so a ton of
// rebar and a tower crane were the same kind of document. Nothing recorded
// how much of a thing there is, what unit it is sold in, whether it is new,
// whether it is delivered, or whether it is for sale at all.
//
// Shaped on [Property] rather than on what it replaces, because the
// marketplace has the property board's problem: strangers publishing to a
// public surface. Same governance — born pending, edits return to review, the
// moderator confined to the review fields — and the same liveness gate.
//
// The web mirror is `webapp/src/lib/models/listing.ts`, and the two must
// agree: they read and write the same documents.

/// Where a listing stands with the admin who has to let it through.
///
/// Persisted by `.name`; an unknown value degrades to [pending], because a
/// build that does not recognise a status must never render it as approved.
enum ListingStatus { pending, approved, rejected }

ListingStatus _statusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final ListingStatus s in ListingStatus.values) {
    if (s.name == raw) return s;
  }
  return ListingStatus.pending;
}

extension ListingStatusLabel on ListingStatus {
  String get label {
    switch (this) {
      case ListingStatus.pending:
        return 'قيد المراجعة';
      case ListingStatus.approved:
        return 'منشور';
      case ListingStatus.rejected:
        return 'مرفوض';
    }
  }
}

/// Whether the thing is still to be had.
enum ListingDealStatus { available, reserved, sold }

ListingDealStatus _dealStatusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final ListingDealStatus s in ListingDealStatus.values) {
    if (s.name == raw) return s;
  }
  // Absent or empty is the document written before the field existed: for
  // sale. A WORD this build does not know is a newer state — the day the
  // vocabulary gains a member, an old build is still installed — and the wrong
  // direction to be wrong in is "for sale": it shows, marked reserved, and is
  // never presented as available (mokawlon-c8, 53a). Load-bearing on `isLive`,
  // which drops only `sold`: `reserved` stays on the board with its chip — an
  // unknown word must not vanish a listing either.
  return raw.isEmpty ? ListingDealStatus.available : ListingDealStatus.reserved;
}

/// The SALE's words for a state. A rent and a wanted post say them differently («تم التأجير», «تمت تلبية الطلب»): a screen that draws a listing's
/// state asks the listing ([Listing.statusLabel], [Listing.dealWord]), never this.
extension ListingDealStatusLabel on ListingDealStatus {
  String get label {
    switch (this) {
      case ListingDealStatus.available:
        return 'متاح';
      case ListingDealStatus.reserved:
        return 'محجوز';
      case ListingDealStatus.sold:
        return 'تم البيع';
    }
  }
}

/// How the price is to be read.
///
/// `unstated` is the empty string on the wire, and it is load-bearing: it is
/// what lets one ruleset govern both the migrated listings — which have
/// nothing to say about how their price was meant — and new ones, with no
/// grandfather branch.
///
/// `perSixMonths` and `perYear` are a rental's (goods plan B1a, 0516): time units like the four before them, so the server gives a six-months
/// or a yearly price on an offer that is not a hire the same refusal as an hourly one (`price_unit_not_for_offer`), and the form that
/// offers them is a later batch, so today's price-unit row leaves them out ([priceUnitsFor] lists neither, for any offer).
/// Their place is the database enum's, after `perMonth` (0015's drift test holds this declaration to it, in order).
enum ListingPriceUnit { total, perUnit, perHour, perDay, perWeek, perMonth, perSixMonths, perYear, unstated }

ListingPriceUnit _priceUnitFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final ListingPriceUnit u in ListingPriceUnit.values) {
    if (u == ListingPriceUnit.unstated) continue;
    if (u.name == raw) return u;
  }
  return ListingPriceUnit.unstated;
}

/// The wire value: `unstated` is written as an empty string, not as its name.
String priceUnitToJson(ListingPriceUnit u) =>
    u == ListingPriceUnit.unstated ? '' : u.name;

extension ListingPriceUnitLabel on ListingPriceUnit {
  /// What the publish form offers as the choice. The site's own copy is the
  /// `<option>` list in `webapp/src/components/me/ListingForm.tsx` — same
  /// words, same order.
  ///
  /// [ListingPriceUnit.perUnit] reads «لكل وحدة» only when no sale unit has
  /// been chosen; once one has, the form says «لكل طن» instead, because that
  /// is what the price will actually render as.
  String get label {
    switch (this) {
      case ListingPriceUnit.total:
        return 'الإجمالي';
      case ListingPriceUnit.perUnit:
        return 'لكل وحدة';
      case ListingPriceUnit.perHour:
        return 'لكل ساعة';
      case ListingPriceUnit.perDay:
        return 'لكل يوم';
      case ListingPriceUnit.perWeek:
        return 'لكل أسبوع';
      case ListingPriceUnit.perMonth:
        return 'لكل شهر';
      case ListingPriceUnit.perSixMonths:
        return 'لكل 6 أشهر';
      case ListingPriceUnit.perYear:
        return 'لكل سنة';
      case ListingPriceUnit.unstated:
        return '';
    }
  }
}

/// Whether the unit counts time: «لكل ساعة / يوم / أسبوع / شهر / 6 أشهر / سنة», the price of a hire: the server's `TIMED_PRICE_UNITS`.
extension ListingPriceUnitTimed on ListingPriceUnit {
  bool get isTimed {
    switch (this) {
      case ListingPriceUnit.perHour:
      case ListingPriceUnit.perDay:
      case ListingPriceUnit.perWeek:
      case ListingPriceUnit.perMonth:
      case ListingPriceUnit.perSixMonths:
      case ListingPriceUnit.perYear:
        return true;
      case ListingPriceUnit.total:
      case ListingPriceUnit.perUnit:
      case ListingPriceUnit.unstated:
        return false;
    }
  }
}

/// What «السعر لكل» is allowed to be, by what is offered (owner, 25 Nov 2026, pathwalk item 30).
extension ListingOfferPricing on ListingOfferType {
  /// Whether the price may count time: a rent, or a wish to rent. An item for sale, or wanted to buy, is not hired by the
  /// hour; «٤٥ ريال / ساعة» on a bag of cement was the walk's finding (F42). The API refuses it too
  /// (`price_unit_not_for_offer`), by the same nine offer types.
  bool get takesTimedPrice => group == ListingOfferGroup.rent || this == ListingOfferType.wantedRent;
}

/// The choices of «السعر لكل» for [offer], in the order the form draws them: the first is what a seller who touched nothing
/// gets ([defaultPriceUnitFor]). The hour, day, week and month only for an offer that takes them ([takesTimedPrice]). Never the six
/// months or the year (goods plan B1a): the server takes them from a hire already, and the rent form that offers them is a later batch,
/// so today's form leaves them out for every offer (pinned in listing_price_unit_test.dart).
List<ListingPriceUnit> priceUnitsFor(ListingOfferType offer) {
  const List<ListingPriceUnit> timed = <ListingPriceUnit>[
    ListingPriceUnit.perHour,
    ListingPriceUnit.perDay,
    ListingPriceUnit.perWeek,
    ListingPriceUnit.perMonth,
  ];
  switch (offer.group) {
    case ListingOfferGroup.sale:
      return const <ListingPriceUnit>[ListingPriceUnit.perUnit, ListingPriceUnit.total];
    case ListingOfferGroup.rent:
      return const <ListingPriceUnit>[...timed, ListingPriceUnit.total, ListingPriceUnit.perUnit];
    case ListingOfferGroup.wanted:
      return offer.takesTimedPrice
          ? const <ListingPriceUnit>[ListingPriceUnit.total, ...timed, ListingPriceUnit.perUnit]
          : const <ListingPriceUnit>[ListingPriceUnit.total, ListingPriceUnit.perUnit];
  }
}

/// What «السعر لكل» says before the seller chooses. An item for sale is priced by its own unit, the one the seller picked
/// above it («٤٥ ريال / م²»): «الإجمالي» read as 45 riyals for 500 م² (F42). A hire by the period its offer is named for
/// (إيجار يومي: لكل يوم, the period [Listing.period] reads an old rent as). A «مطلوب» post states a budget,
/// which is the whole.
ListingPriceUnit defaultPriceUnitFor(ListingOfferType offer) {
  switch (offer) {
    case ListingOfferType.sale:
    case ListingOfferType.clearance:
    case ListingOfferType.exchange:
      return ListingPriceUnit.perUnit;
    case ListingOfferType.dailyRent:
    case ListingOfferType.withOperator:
    case ListingOfferType.rent:
      return ListingPriceUnit.perDay;
    case ListingOfferType.weeklyRent:
      return ListingPriceUnit.perWeek;
    case ListingOfferType.monthlyRent:
      return ListingPriceUnit.perMonth;
    case ListingOfferType.wantedBuy:
    case ListingOfferType.wantedRent:
      return ListingPriceUnit.total;
  }
}

/// What condition the thing is in — the first question any buyer asks, and the
/// one the feature this replaces had no answer for.
enum ListingCondition { isNew, likeNew, used, refurbished, scrap, unstated }

const Map<ListingCondition, String> _conditionWire = <ListingCondition, String>{
  ListingCondition.isNew: 'new',
  ListingCondition.likeNew: 'likeNew',
  ListingCondition.used: 'used',
  ListingCondition.refurbished: 'refurbished',
  ListingCondition.scrap: 'scrap',
  ListingCondition.unstated: '',
};

ListingCondition _conditionFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final MapEntry<ListingCondition, String> e in _conditionWire.entries) {
    if (e.value == raw && e.value.isNotEmpty) return e.key;
  }
  return ListingCondition.unstated;
}

String conditionToJson(ListingCondition c) => _conditionWire[c] ?? '';

extension ListingConditionLabel on ListingCondition {
  String get label {
    switch (this) {
      case ListingCondition.isNew:
        return 'جديد';
      case ListingCondition.likeNew:
        return 'شبه جديد';
      case ListingCondition.used:
        return 'مستعمل';
      case ListingCondition.refurbished:
        return 'مجدّد';
      case ListingCondition.scrap:
        return 'سكراب';
      case ListingCondition.unstated:
        return '';
    }
  }
}

/// How far the seller will deliver.
enum ListingDeliveryScope { none, city, region, kingdom, unstated }

ListingDeliveryScope _deliveryScopeFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final ListingDeliveryScope s in ListingDeliveryScope.values) {
    if (s == ListingDeliveryScope.unstated) continue;
    if (s.name == raw) return s;
  }
  return ListingDeliveryScope.unstated;
}

String deliveryScopeToJson(ListingDeliveryScope s) =>
    s == ListingDeliveryScope.unstated ? '' : s.name;

extension ListingDeliveryScopeLabel on ListingDeliveryScope {
  String get label {
    switch (this) {
      case ListingDeliveryScope.none:
        return 'بدون توصيل';
      case ListingDeliveryScope.city:
        return 'توصيل داخل المدينة';
      case ListingDeliveryScope.region:
        return 'توصيل داخل المنطقة';
      case ListingDeliveryScope.kingdom:
        return 'توصيل لجميع المناطق';
      case ListingDeliveryScope.unstated:
        return '';
    }
  }
}

/// The catalogue's Arabic condition options, folded onto the stored enum.
///
/// The seller answers «الحالة» as one of seven catalogue options; the board
/// filters on five enum values. This is the fold, and it is lossy on purpose —
/// «مستعمل - ممتاز» and «شبه جديد» are the same thing to a buyer scanning a
/// filter, and «فائض مشروع» is used stock however it got there.
///
/// The site keeps its own copy in `webapp/src/components/me/ListingForm.tsx`
/// (`conditionKey`). KEEP THE TWO IN SYNC — both forms write the same field of
/// the same document, and a disagreement means the same answer filters
/// differently depending on which one the seller used.
ListingCondition conditionFromOption(String? option) {
  switch ((option ?? '').trim()) {
    case 'جديد':
      return ListingCondition.isNew;
    case 'شبه جديد':
    case 'مستعمل - ممتاز':
      return ListingCondition.likeNew;
    case 'مستعمل':
    case 'مستعمل - جيد':
    case 'مستعمل - يحتاج صيانة':
    case 'فائض مشروع':
      return ListingCondition.used;
    case 'مجدّد':
      return ListingCondition.refurbished;
    case 'سكراب':
      return ListingCondition.scrap;
    default:
      return ListingCondition.unstated;
  }
}

/// Likewise for «نطاق التوصيل», which the board also filters on.
/// The site's copy is `deliveryScopeKey` in the same file.
ListingDeliveryScope deliveryScopeFromOption(String? option) {
  switch ((option ?? '').trim()) {
    case 'بدون توصيل':
      return ListingDeliveryScope.none;
    case 'داخل المدينة':
      return ListingDeliveryScope.city;
    case 'داخل المنطقة':
      return ListingDeliveryScope.region;
    case 'جميع مناطق المملكة':
      return ListingDeliveryScope.kingdom;
    default:
      return ListingDeliveryScope.unstated;
  }
}

/// Whether a listing with this scope delivers at all.
///
/// `deliveryAvailable` is a stored, indexed field — the board's delivery filter
/// queries it — and `deliveryScope` is what the detail page prints. They are
/// two halves of one fact, so the boolean is DERIVED from the scope and never
/// asked for separately. The site's publish form used to ask both, and a seller
/// who answered «بدون توصيل» and ticked «التوصيل متاح» got a listing the filter
/// returned and the page contradicted; the indexed half always won.
///
/// The TypeScript half is `deliveryAvailableFor` in
/// `webapp/src/lib/models/listing.ts`. KEEP THE TWO IN SYNC — both forms write
/// the same field of the same document.
bool deliveryAvailableFor(ListingDeliveryScope scope) =>
    scope != ListingDeliveryScope.unstated &&
    scope != ListingDeliveryScope.none;

/// Every place value a filter should match for a listing in [city]: the city
/// itself, and the region containing it.
///
/// Denormalised onto the Firestore document so one `array-contains` answered
/// both a city filter and a region filter. The alternative — expanding a
/// region into a `whereIn` over its cities — could not be used there, because
/// the board ALSO sent `category whereIn` for a whole group and Firestore caps
/// a query's disjunction combinations at 30: الرياض (21 values) times a
/// twelve-type group is 252 and would be refused outright.
///
/// `firestore.rules` additionally pinned `city in placeTags`, so a listing
/// could not claim to be somewhere it was not. The API filters by its own
/// city and region ids and is sent none of this (`listingDraftToApi`).
List<String> listingPlaceTags(String city, [String district = '']) {
  final String place = city.trim();
  if (place.isEmpty) return const <String>[];
  final String region = AllCities.regionOf(place);
  final String neighbourhood = Districts.tag(place, district);
  return <String>[
    // The city stays first, as it does for a property: it is the exact-city tag
    // every lookalike query reads.
    place,
    if (region.isNotEmpty && region != place) region,
    // The حي, qualified by its city — see [Districts.tag] for why an
    // unqualified name here would make حي الرياض in الجبيل answer a search for
    // the capital. Absent when the seller picked no district, or picked one the
    // vocabulary does not list.
    if (neighbourhood.isNotEmpty && Districts.isDistrictOf(place, district))
      neighbourhood,
  ];
}

class Listing {
  const Listing({
    required this.id,
    required this.ownerPhone,
    required this.ownerName,
    required this.ownerImageUrl,
    this.ownerRatings,
    required this.contactPhone,
    this.isCard = false,
    required this.title,
    required this.description,
    required this.category,
    required this.offerType,
    required this.condition,
    required this.brand,
    required this.model,
    required this.quantity,
    required this.unit,
    required this.minOrder,
    required this.price,
    required this.priceUnit,
    required this.priceNegotiable,
    required this.priceText,
    required this.vatIncluded,
    required this.region,
    required this.city,
    required this.district,
    required this.placeTags,
    required this.locationUrl,
    required this.deliveryAvailable,
    required this.deliveryScope,
    required this.images,
    required this.specs,
    required this.date,
    required this.expiresAt,
    required this.status,
    required this.dealStatus,
    required this.reviewNote,
    required this.reviewedAt,
    required this.reviewedBy,
    required this.isActive,
    required this.views,
    required this.legacySlug,
    this.uploadIds = const <String?>[],
    this.takenDown = false,
  });

  final String id;

  final String ownerPhone;
  final String ownerName;
  final String ownerImageUrl;

  /// The seller's ratings, the three kinds and the overall, as their profile's card shows them (the detail's `sellerRatings`;
  /// owner, 14 Nov 2026: «Show the publisher's stars on … the goods page»). Null where it was not carried: a board's card, or a
  /// server from before it. Never written back.
  final RatingsSummary? ownerRatings;
  final String contactPhone;

  /// A board's card (H1 and its strips): the fields a card needs and
  /// not the advert — no contact number (H1 withholds it), one photograph. The page it opens reads the advert whole by its id (rev22,
  /// O-2). Set only by the API's board reader, never read from a document (the
  /// reader's argument to [Listing.fromJson]), never written.
  final bool isCard;


  final String title;
  final String description;

  /// The catalogue leaf key. The group is never stored — a group filter
  /// expands to the keys under it, which keeps the category axis to one
  /// indexed field.
  final String category;
  final ListingOfferType offerType;
  final ListingCondition condition;
  final String brand;
  final String model;

  final num quantity;
  final String unit;
  final num minOrder;

  /// Zero means «السعر عند الطلب», the property board's convention.
  final num price;
  final ListingPriceUnit priceUnit;
  final bool priceNegotiable;

  /// The seller's own wording, verbatim, never parsed — «من ٥٠٠ إلى ١٠٠٠».
  /// The old field was free text and this is where it went, which is what made
  /// the migration lossless: the number became sortable and the sentence
  /// survived.
  final String priceText;
  final bool vatIncluded;

  final String region;
  final String city;
  final String district;

  /// The city plus its region, so one `array-contains` answers both.
  final List<String> placeTags;
  final String locationUrl;
  final bool deliveryAvailable;
  final ListingDeliveryScope deliveryScope;

  final List<String> images;
  final Map<String, dynamic> specs;

  final String date;
  final String expiresAt;
  final ListingStatus status;
  final ListingDealStatus dealStatus;
  final String reviewNote;
  final String reviewedAt;
  final String reviewedBy;
  final bool isActive;
  final int views;

  /// TAKEDOWN READ-ONLY: hidden after a report's review and served only to its owner, on their own
  /// list (0384). Read-only there: its detail answers 404 and every write on it is refused.
  final bool takenDown;

  /// `{sellerPhone}__{date}`, on migrated listings only — the key the old
  /// `/marketplace/{phone}__{date}` links resolve through.
  final String legacySlug;

  /// The uploads behind [images], in the same order (H4d): what the write
  /// routes take, never an address. TRANSIENT — the document shape carries
  /// addresses, so `toJson` leaves this out and `fromJson` reads none from the
  /// map; a form fills it from its `PickedPhoto`s. Null for a photograph the
  /// migration carried over as an address, which an API edit keeps by that
  /// address (H4i).
  final List<String?> uploadIds;

  ListingOfferGroup get offerGroup => offerType.group;

  ListingTypeSpec? get spec => kListingTypes[category];

  String get typeLabel => spec?.label ?? category;

  ListingFamily? get family => spec?.group.family;

  /// Whether this listing may be shown at all.
  ///
  /// `expiresAt` errs OPEN when it cannot be parsed: a malformed date must not
  /// unpublish approved content, and the migrated listings carry stamps
  /// written by an older build. There is no licence to err closed on here — a
  /// bag of cement needs no REGA number.
  bool get isLive {
    if (status != ListingStatus.approved || !isActive) return false;
    if (dealStatus == ListingDealStatus.sold) return false;
    if (isRunEnded) return false;
    return true;
  }

  /// Whether the listing's own run is over (`expiresAt`, set at the approval):
  /// a predicate of its own, as the site's `isRunEnded` is, so the seller's
  /// pill, notice and pause switch read the board's definition rather than
  /// `!isLive`, which a pause makes true too. Errs OPEN, as [isLive] does.
  bool get isRunEnded {
    final DateTime? expires = DateTime.tryParse(expiresAt.replaceFirst(' ', 'T'));
    return expires != null && !expires.isAfter(DateTime.now());
  }

  // ----------------------------------------------------------- the readers
  //
  // ONE PLACE EVERY SURFACE ASKS (goods plan §6, B2): the board's card, the page, «عروضي», the chat's card, the queue, the share text. The
  // stored offer is one of ten keys; what a person reads is one of four modes ([ListingMode]), so the old keys fold here, on READ, and
  // nothing stored is rewritten. A listing a build writes the new way and one an old build wrote read the same.

  /// How this good is offered: sale, rent, wanted to buy, wanted to rent.
  ListingMode get mode => listingModeOf(offerType);

  /// The chip: «للبيع» (and the old «تصفية», «مبادلة»), «للإيجار» (and the four old rents), «مطلوب للشراء», «مطلوب للإيجار».
  String get offerLabel => mode.label;

  /// The period a rent, or a wish to rent, is priced by. A stored time unit wins, whatever the old offer was named for: a «إيجار يومي»
  /// priced «لكل شهر» reads per month. Where none is stored, an old rent reads as the period its key is named for (`withOperator` as a day,
  /// as the offer always meant); a `rent` or a `wantedRent` with none has none. Null for a sale and a wanted buy.
  ListingPriceUnit? get period {
    if (!mode.isTimed) return null;
    if (priceUnit.isTimed) return priceUnit;
    switch (offerType) {
      case ListingOfferType.dailyRent:
      case ListingOfferType.withOperator:
        return ListingPriceUnit.perDay;
      case ListingOfferType.weeklyRent:
        return ListingPriceUnit.perWeek;
      case ListingOfferType.monthlyRent:
        return ListingPriceUnit.perMonth;
      default:
        return null;
    }
  }

  /// Whether the seller said nothing about the price: no number and no words of their own.
  bool get priceOnRequest => priceText.trim().isEmpty && price <= 0;

  /// The price with no word around it, or '' for none: «900 ريال / طن», «450 ريال / يوم», «18,000 ريال للكمية كاملة», or the seller's own words
  /// verbatim. A hire is per its period; a sale per the unit it is counted in; an old sale priced «الإجمالي» for more than one of the thing
  /// says so («للكمية كاملة»), never a bare «ريال» a buyer reads as each; a time unit on a sale is nobody's «per» («… ريال»).
  String get priceFigure {
    final String words = priceText.trim();
    if (words.isNotEmpty) return words;
    if (price <= 0) return '';
    final String n = listingMoney(price);
    final ListingPriceUnit? per = period;
    if (per != null) return '$n ${listingPeriodWords(per)!.pill}';
    final String counted = unit.trim();
    switch (priceUnit) {
      case ListingPriceUnit.perUnit:
        return counted.isEmpty ? '$n ريال' : '$n ريال / ${listingUnitPill(counted)}';
      case ListingPriceUnit.total:
        return quantity > 1 && !mode.isTimed ? '$n ريال للكمية كاملة' : '$n ريال';
      case ListingPriceUnit.perHour:
      case ListingPriceUnit.perDay:
      case ListingPriceUnit.perWeek:
      case ListingPriceUnit.perMonth:
      case ListingPriceUnit.perSixMonths:
      case ListingPriceUnit.perYear:
      case ListingPriceUnit.unstated:
        return '$n ريال';
    }
  }

  /// The price, as a person reads it, by what is offered (goods plan §6).
  ///
  /// In order of what the seller actually told us: their own words if they wrote any, then a number with what it is per, then what is
  /// missing: a sale «السعر عند الطلب»; a rent «إيجار يومي · السعر عند الطلب» (the period is kept without a price); a wanted post
  /// «الميزانية غير محددة», never «السعر عند الطلب» (a wish has a budget, not a price). A wanted post's number is its budget:
  /// «الميزانية 900 ريال / طن». Grouped in thousands, as the property price is.
  String get priceLabel {
    final String words = priceText.trim();
    if (words.isNotEmpty) return words;
    final String figure = priceFigure;
    final ListingPriceUnit? per = period;
    final ListingPeriodWords? perWords = per == null ? null : listingPeriodWords(per);
    switch (mode) {
      case ListingMode.sale:
        return figure.isEmpty ? 'السعر عند الطلب' : figure;
      case ListingMode.rent:
        if (figure.isNotEmpty) return figure;
        return perWords == null ? 'السعر عند الطلب' : '${perWords.card} · السعر عند الطلب';
      case ListingMode.wantedBuy:
        return figure.isEmpty ? 'الميزانية غير محددة' : 'الميزانية $figure';
      case ListingMode.wantedRent:
        if (figure.isNotEmpty) return 'الميزانية $figure';
        return perWords == null ? 'الميزانية غير محددة' : '${perWords.wantedCard} · الميزانية غير محددة';
    }
  }

  /// «200 طن», «2.5 طن»: the quantity with its unit, whole numbers whole and the decimals it has. '' when there is none.
  String get quantityText {
    if (quantity <= 0) return '';
    final String n = listingNumber(quantity);
    return unit.trim().isEmpty ? n : '$n ${listingUnitPill(unit)}';
  }

  /// «10 طن»: the lowest order, as [quantityText]. '' when there is none.
  String get minOrderText {
    if (minOrder <= 0) return '';
    final String n = listingNumber(minOrder);
    return unit.trim().isEmpty ? n : '$n ${listingUnitPill(unit)}';
  }

  /// «مع مشغّل» for a hire the specs say comes with its operator (an old `withOperator` offer whose question was never answered counts), and
  /// for a wish to rent the specs say wants one; «بدون مشغّل» for a wish that says it wants none; '' otherwise and for a sale.
  String get operatorWord {
    switch (mode) {
      case ListingMode.rent:
        final String answer = '${specs['withOperator'] ?? ''}'.trim();
        if (answer == 'مع مشغل') return 'مع مشغّل';
        if (answer.isEmpty && offerType == ListingOfferType.withOperator) return 'مع مشغّل';
        return '';
      case ListingMode.wantedRent:
        final String scope = '${specs['requestScope'] ?? ''}';
        if (scope.contains('بدون مشغل')) return 'بدون مشغّل';
        if (scope.contains('مع مشغل')) return 'مع مشغّل';
        return '';
      case ListingMode.sale:
      case ListingMode.wantedBuy:
        return '';
    }
  }

  /// The one scan line on a card (goods plan §6): «متوفر 50 طن · جديد · توصيل داخل المنطقة» for a sale, «مطلوب 50 طن · جديد» for a wish to
  /// buy, «مع مشغّل · جديد» for a rent. A rent has no quantity: its first word is its operator, and its period only where the price line
  /// does not already say it (the seller's own words for the price do not).
  ///
  /// A hand-picked handful, not a walk of the catalogue — the card has one line for it and the detail page is where every answer is replayed.
  String get metaLine {
    final List<String> parts = <String>[];
    switch (mode) {
      case ListingMode.sale:
        if (quantityText.isNotEmpty) parts.add('متوفر $quantityText');
      case ListingMode.wantedBuy:
        if (quantityText.isNotEmpty) parts.add('مطلوب $quantityText');
      case ListingMode.rent:
      case ListingMode.wantedRent:
        final ListingPriceUnit? per = period;
        if (per != null && priceText.trim().isNotEmpty) {
          final ListingPeriodWords w = listingPeriodWords(per)!;
          parts.add(mode == ListingMode.rent ? w.card : w.wantedCard);
        }
        if (operatorWord.isNotEmpty) parts.add(operatorWord);
    }
    if (condition != ListingCondition.unstated) {
      parts.add(condition.label);
    } else if (brand.isNotEmpty) {
      parts.add(brand);
    }
    if (deliveryAvailable &&
        deliveryScope != ListingDeliveryScope.unstated &&
        deliveryScope != ListingDeliveryScope.none) {
      parts.add(deliveryScope.label);
    }
    return parts.join(' · ');
  }

  /// The card's second, smaller line: «كاتربيلر 320D · أقل طلب 5 طن». The make and model, and the lowest order on a SALE only (a rent, and a
  /// wish, have no lowest order).
  String get footLine {
    final List<String> parts = <String>[];
    final String maker = brand.trim();
    if (maker.isNotEmpty) parts.add(model.trim().isEmpty ? maker : '$maker ${model.trim()}');
    if (mode == ListingMode.sale && minOrderText.isNotEmpty) parts.add('أقل طلب $minOrderText');
    return parts.join(' · ');
  }

  /// The word for [state] on THIS good (goods plan §4.3): a sale is «متاح / محجوز / تم البيع», a rent «متاح للتأجير / محجوز / تم التأجير», a wanted
  /// post «— / قيد الاتفاق / تمت تلبية الطلب». [forChoice]: where the owner picks the state, a wanted post that is open is «مفتوح».
  String dealWord(ListingDealStatus state, {bool forChoice = false}) => listingStatusWord(mode, state, forChoice: forChoice);

  /// Where this good stands, in its own mode's word: '' for an open wanted post, which no list marks.
  String get statusLabel => dealWord(dealStatus);

  /// Who published it and who is on the other side, by mode: «البائع» / «المشتري», «المؤجّر» / «المستأجر», «صاحب الطلب» / «المورّد».
  ListingParties get parties => listingParties(mode);

  Map<String, dynamic> toJson() => <String, dynamic>{
        'ownerPhone': ownerPhone,
        'ownerName': ownerName,
        'ownerImageUrl': ownerImageUrl,
        'contactPhone': contactPhone,
        'title': title,
        'description': description,
        'category': category,
        'offerType': offerType.name,
        'offerGroup': offerType.group.name,
        'condition': conditionToJson(condition),
        'brand': brand,
        'model': model,
        'quantity': quantity,
        'unit': unit,
        'minOrder': minOrder,
        'price': price,
        'priceUnit': priceUnitToJson(priceUnit),
        'priceNegotiable': priceNegotiable,
        'priceText': priceText,
        'vatIncluded': vatIncluded,
        'region': region,
        'city': city,
        'district': district,
        'placeTags': placeTags,
        'locationUrl': locationUrl,
        'deliveryAvailable': deliveryAvailable,
        'deliveryScope': deliveryScopeToJson(deliveryScope),
        'images': images,
        'specs': specs,
        'date': date,
        'expiresAt': expiresAt,
        'status': status.name,
        'dealStatus': dealStatus.name,
        'isActive': isActive,
        'legacySlug': legacySlug,
      };

  factory Listing.fromJson(Map<dynamic, dynamic> e,
      {required String id, List<String?> uploadIds = const <String?>[], bool isCard = false}) {
    final Map<String, dynamic> specs = <String, dynamic>{};
    final dynamic rawSpecs = e['specs'];
    if (rawSpecs is Map) {
      rawSpecs.forEach((dynamic key, dynamic value) {
        specs[asString(key)] = value;
      });
    }
    return Listing(
      isCard: isCard,
      id: id,
      ownerPhone: asString(e['ownerPhone']),
      ownerName: asString(e['ownerName']),
      ownerImageUrl: asString(e['ownerImageUrl']),
      ownerRatings: RatingsSummary.tryParse(e['ownerRatings']),
      contactPhone: asString(e['contactPhone']),
      title: asString(e['title']),
      description: asString(e['description']),
      // The raw key survives even when this build's catalogue lacks it: a
      // listing written by a newer build must not crash an older board.
      category: asString(e['category']),
      offerType: listingOfferTypeFrom(e['offerType'], group: e['offerGroup']),
      condition: _conditionFrom(e['condition']),
      brand: asString(e['brand']),
      model: asString(e['model']),
      quantity: asNum(e['quantity']),
      unit: asString(e['unit']),
      minOrder: asNum(e['minOrder']),
      price: asNum(e['price']),
      priceUnit: _priceUnitFrom(e['priceUnit']),
      priceNegotiable: asBool(e['priceNegotiable']),
      priceText: asString(e['priceText']),
      vatIncluded: asBool(e['vatIncluded']),
      region: asString(e['region']),
      city: asString(e['city']),
      district: asString(e['district']),
      placeTags: asList(e['placeTags'])
          .map((dynamic t) => asString(t))
          .where((String t) => t.isNotEmpty)
          .toList(),
      locationUrl: asString(e['locationUrl']),
      deliveryAvailable: asBool(e['deliveryAvailable']),
      deliveryScope: _deliveryScopeFrom(e['deliveryScope']),
      images: asList(e['images'])
          .map((dynamic url) => asString(url))
          .where((String url) => url.isNotEmpty)
          .toList(),
      specs: specs,
      date: asString(e['date']),
      expiresAt: asString(e['expiresAt']),
      status: _statusFrom(e['status']),
      dealStatus: _dealStatusFrom(e['dealStatus']),
      reviewNote: asString(e['reviewNote']),
      reviewedAt: asString(e['reviewedAt']),
      reviewedBy: asString(e['reviewedBy']),
      isActive: asBool(e['isActive'], fallback: true),
      views: asNum(e['views']).toInt(),
      legacySlug: asString(e['legacySlug']),
      uploadIds: uploadIds,
      takenDown: e['takenDown'] == true,
    );
  }
}

/// How the board is ordered. `oldest` (owner, 17 Nov 2026: «الأقدم أولًا» in the goods drawer) is
/// H1's `oldest`, `newest` reversed whole.
enum ListingSort { newest, oldest, cheapest, dearest }

const Map<ListingSort, String> kListingSortLabel = <ListingSort, String>{
  ListingSort.newest: 'الأحدث',
  ListingSort.oldest: 'الأقدم',
  ListingSort.cheapest: 'الأقل سعراً',
  ListingSort.dearest: 'الأعلى سعراً',
};
