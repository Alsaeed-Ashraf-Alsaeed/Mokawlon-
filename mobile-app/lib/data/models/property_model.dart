// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../places.dart';
import '../arabic_text.dart';
import '../properties/property_schema.dart';
import 'asked_service_model.dart' show AskedService;
import 'json_parsing.dart';
import 'ratings_summary_model.dart';

/// Where a listing stands with the admin who has to let it through.
///
/// Same machine as `SponsoredAdStatus`, for the same reason: the properties
/// strip and board are public surfaces where anybody can put arbitrary text
/// and photos in front of every user, so they are reviewed *before* they are
/// shown. And Saudi real-estate advertising is regulated — REGA requires a
/// licence per advertisement with mandatory disclosures — so the queue is
/// also where a listing with no licence number stops.
///
/// Persisted by `.name`; unknown values degrade to [pending] — a build that
/// does not recognise a status must never render it as approved.
enum PropertyStatus {
  pending,
  approved,
  rejected;

  String get label {
    switch (this) {
      case PropertyStatus.pending:
        return 'قيد المراجعة';
      case PropertyStatus.approved:
        return 'منشور';
      case PropertyStatus.rejected:
        return 'مرفوض';
    }
  }
}

PropertyStatus _statusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final PropertyStatus status in PropertyStatus.values) {
    if (status.name == raw) return status;
  }
  return PropertyStatus.pending;
}

/// The owner's own answer about the deal, independent of review [status] and
/// of the [Property.isActive] pause switch.
///
/// Marking a villa sold must not need an admin, and must not re-open review —
/// nothing about the content changed. G9 (`PATCH /properties/:id/flags`) lets
/// the owner move this field (and `isActive`) without touching anything else.
enum PropertyDealStatus {
  available,
  reserved,
  closed;

  /// The state's own name, closed's for every offer at once. One property says its offer's verb instead: `closedAdWord` (property_card.dart).
  String get label {
    switch (this) {
      case PropertyDealStatus.available:
        return 'متاح';
      case PropertyDealStatus.reserved:
        return 'محجوز';
      case PropertyDealStatus.closed:
        return 'تم البيع / التأجير';
    }
  }
}

PropertyDealStatus _dealStatusFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final PropertyDealStatus status in PropertyDealStatus.values) {
    if (status.name == raw) return status;
  }
  return PropertyDealStatus.available;
}

/// Who is doing the advertising, in REGA's terms.
///
/// Art. 5 of the marketing-and-advertising regulation requires the advertiser
/// named, and a broker (وسيط) must additionally show their FAL activity
/// licence. Since 0484 a broker's FAL is the ACCOUNT's, checked once at REGA; [agent] is no longer offered on a new
/// advertisement (an old one keeps it, with its typed number).
enum AdvertiserRole {
  owner,
  broker,
  agent;

  String get label {
    switch (this) {
      case AdvertiserRole.owner:
        return 'مالك العقار';
      case AdvertiserRole.broker:
        return 'وسيط عقاري';
      case AdvertiserRole.agent:
        return 'مفوّض عن المالك';
    }
  }
}

AdvertiserRole _roleFrom(dynamic value) {
  final String raw = asString(value).trim();
  for (final AdvertiserRole role in AdvertiserRole.values) {
    if (role.name == raw) return role;
  }
  return AdvertiserRole.owner;
}

/// One property listing, at `properties/{id}`.
///
/// ## Why this is a top-level collection
///
/// The same reason `sponsoredAds` is: the two hot queries — "every approved
/// listing, newest first" for the public surfaces, "every pending one" for
/// the admin queue — cut across authors, so a subcollection would force
/// collection-group reads and [ownerPhone] would have to reconstruct the path
/// anyway.
///
/// ## What lives top-level vs inside [specs]
///
/// Everything a query or a rule touches is a top-level field: city, type,
/// offer, price, area, the licence block, the review block. The per-type
/// answers — rooms, boundary lengths, ceiling heights — live in the [specs]
/// map, whose *contents* the rules cannot validate (only its size). The
/// catalogue in `property_schema.dart` is what gives those keys meaning.
///
/// [ownerName] and [ownerImageUrl] are a publish-time snapshot of the author,
/// exactly like `SponsoredAd.publisherName` — the card must not cost an extra
/// read per row. The authority for ownership is [ownerPhone] alone.
class Property {
  Property({
    required this.id,
    required this.title,
    required this.ownerPhone,
    required this.ownerName,
    required this.date,
    required this.propertyType,
    this.description = '',
    this.ownerImageUrl = '',
    this.ownerRatings,
    this.contactPhone = '',
    this.advertiserRole = AdvertiserRole.owner,
    this.offerType = PropertyOfferType.sale,
    this.region = '',
    this.city = '',
    this.district = '',
    this.lat,
    this.lng,
    this.servedLive = false,
    this.isCard = false,
    this.locationUrl = '',
    this.nationalAddress = '',
    this.area = 0,
    this.price = 0,
    this.priceNegotiable = false,
    this.adLicenseNumber = '',
    this.adLicenseExpiry = '',
    this.falLicenseNumber = '',
    this.extraLicenseNumber = '',
    this.adLicenceCheckId,
    this.adLicenceChecked = false,
    this.falVerified = false,
    this.extraLicensed = false,
    this.specLicences = const <String>[],
    this.falHidden = false,
    this.takenByYou = false,
    this.nafathVerified = false,
    this.publisherVerified = false,
    this.hasDisputes = false,
    this.rightsNotes = '',
    this.status = PropertyStatus.pending,
    this.dealStatus = PropertyDealStatus.available,
    this.reviewNote = '',
    this.reviewedAt = '',
    this.reviewedBy = '',
    this.isActive = true,
    this.views = 0,
    this.takenDown = false,
    this.taker,
    this.dealRating,
    this.expiresAt = '',
    List<String>? images,
    List<String?>? uploadIds,
    Map<String, dynamic>? specs,
  })  : images = <String>[...(images ?? const <String>[]).take(kMaxPropertyImages)],
        uploadIds = <String?>[...(uploadIds ?? const <String?>[])],
        specs = Map<String, dynamic>.from(specs ?? const <String, dynamic>{});

  /// The advertisement's id, the API's — passed beside the data, never stored in it.
  final String id;

  /// The one line that earns the tap. "شقة 3 غرف حي النرجس" beats a paragraph.
  String title;

  /// The body, shown in full on the detail page.
  String description;

  /// The account that published it: uid == phone, the authority for
  /// ownership, the avatar tap and block filtering.
  final String ownerPhone;

  /// Snapshot of the author at publish time. Decoration, not authority.
  String ownerName;
  String ownerImageUrl;

  /// The advertiser's ratings, the three kinds and the overall, as their profile's card shows them (the detail's
  /// `advertiserRatings`; owner, 14 Nov 2026: «Show the publisher's stars on the property page»). Null where it was not carried: a
  /// board's card, or a server from before it. Never written back.
  final RatingsSummary? ownerRatings;

  /// The number enquiries go to. Empty means "use [ownerPhone]" — REGA
  /// requires the contact route to match the licence application, which the
  /// admin eyeballs in the queue.
  String contactPhone;

  /// Who is advertising: owner, licensed broker, or the owner's agent.
  AdvertiserRole advertiserRole;

  /// A key into [kPropertyTypes]. Unknown keys keep their raw value so a
  /// document written by a newer build still renders (with a generic label)
  /// rather than being misfiled as an apartment.
  final String propertyType;

  /// How it is offered. [PropertyOfferType.group] gives the board tab.
  PropertyOfferType offerType;

  /// Where it is. [city] comes from `AllCities` verbatim and [district] is
  /// free text; [region] is derived from the city by [AllCities.regionOf] at
  /// write time — see [placeTags] for what it is for.
  String region;
  String city;
  String district;

  /// The pin. Null on listings published without one — `wanted` posts, or a
  /// publisher who skipped the map. The API bounds present values to the
  /// Saudi bounding box (property-routes.ts).
  double? lat;
  double? lng;

  /// True for a row the API served from `properties_live`: the server has
  /// already applied approval, activity, the deal, expiry and the licence
  /// clock, and a pin carries none of those fields to re-check. A card DOES
  /// carry the licence expiry and the local check still runs on it: the
  /// window it covers is the cubit's five-minute cache, where a board already
  /// fetched is re-emitted without a re-read, so a card fetched at 23:58 that
  /// lapsed at midnight leaves the screen before 00:03 (c8, 53c). This flag
  /// only stands in where the fields are absent. `toJson` omits it.
  ///
  /// WHY IT IS SAFE — not "only the adapters set it", which `fromJson` cannot
  /// enforce (it reads the key from any map, and property documents are
  /// world-readable). The flag is INERT whenever the expiry is present, and
  /// `firestore.rules`' `propertyLicenceOk()` makes the expiry mandatory on
  /// every non-`wanted` write (create and content edit, the only branches
  /// that admit a new key) — pinned by "a licence without an expiry is
  /// refused" in `backend/rules-tests/properties.test.js`. So a document
  /// carrying `servedLive: true` also carries an expiry, which hands the row
  /// back to the local check. (`wanted` is exempt inside `isLicenceExpired`
  /// already.) Do NOT make the stand-in trim: a whitespace expiry is "expired"
  /// to `isLicenceExpired` and "not absent" here, and that asymmetry fails
  /// closed (mokawlon-c8, 53d).
  final bool servedLive;

  /// A board's card (G1, G2, G6): the fields a card needs and
  /// not the advert — no contact number, one photograph, no advertiser, no
  /// disputes. The page it opens reads the advert whole by its id (rev22,
  /// O-2). Set only by the API's readers of cards — the board's, and «عقاراتي»'s list, whose rows carry no description, specs
  /// or district either (pathwalk F27, 23 Nov 2026; the page then reads the owner's own door first) — never read from a
  /// document (the reader's argument to [Property.fromJson]), never written.
  final bool isCard;

  /// A pasted maps link, host-whitelisted through
  /// [AskedService.mapsUrlOrEmpty] on the way in and at render.
  String locationUrl;

  /// The SPL short address (e.g. "RRRD2929"), optional.
  String nationalAddress;

  /// Square metres. Zero reads as "not stated".
  num area;

  /// The asking amount in riyals. **Zero means «على السوم»** — price on
  /// request, the Saudi convention — so the card and detail page render the
  /// phrase, never "0". A number rather than the free text `goods` carry,
  /// because listings genuinely sort and compare by it later.
  num price;
  bool priceNegotiable;

  /// Photos: full-size download URLs from `Storage.uploadImage`, carrying the
  /// resolution ladder. At least [kMinPropertyImages] except for `wanted`
  /// posts; the rules enforce the same floor.
  List<String> images;

  /// The uploads behind [images], in the same order (H4e-2): what G7/G8 take,
  /// never an address. TRANSIENT — the document shape carries addresses, so
  /// `toJson` leaves this out and `fromJson` reads none from the map; the form
  /// fills it from its `PickedPhoto`s. Null for a photograph the migration
  /// carried over as an address, which an API edit keeps by that address (H4i).
  List<String?> uploadIds;

  /// The per-type answers, keyed by `SpecField.key`. Validated client-side by
  /// `validateSpecs` and by the admin's eyes — the rules only bound its size.
  Map<String, dynamic> specs;

  /// The REGA advertisement licence: number and expiry, both **required** for
  /// everything except `wanted` posts, and both rendered prominently — that
  /// is what the regulation demands, not bookkeeping.
  String adLicenseNumber;
  String adLicenseExpiry;

  /// The FAL brokerage licence — required when [advertiserRole] is not
  /// [AdvertiserRole.owner].
  String falLicenseNumber;

  /// The extra per-offer licence: tourism permit for daily rent, وافي for
  /// off-plan. See [PropertyOfferType.extraLicenceLabel].
  String extraLicenseNumber;

  /// 0484 (the owner, 18 Nov 2026): the «تحقق الآن» at الهيئة العامة للعقار that said [adLicenseNumber] is valid for
  /// this type and city — what a send names (`adLicenceCheckId`). Null when none was made in this form: an edit whose
  /// number, type and city are unchanged keeps the check the advertisement already holds. Written, never read.
  final String? adLicenceCheckId;

  /// The server's word that the ad licence was checked at REGA (the owner's `checks.adLicenceChecked`, the public
  /// detail's `adLicenceChecked`). The badge and «تم التحقق» read this, never a typed number.
  final bool adLicenceChecked;

  /// The advertiser's FAL is verified and current (account-level since 0484): «مرخّص من فال». The number is no
  /// viewer's (the owner, 13 Nov 2026) — the public detail serves it as ''.
  final bool falVerified;

  /// The extra licence (tourism permit, وافي) is on the advertisement: its badge. Typed, read by moderators.
  final bool extraLicensed;

  /// The licence QUESTIONS of this advert (kLicenceSpecBadges) whose answers hold a number, as the public detail names them
  /// (`specLicences`, pwR5-PQ): each is a badge a viewer reads, and the number itself is NOT in [specs] — the public door takes it out for
  /// every reader, the owner and a moderator included (the owner, 13 and 18 Nov 2026). Empty on every row that did not come from that
  /// door: the owner's own copy and the moderators' queue row carry the answers in [specs] and the page badges them from there.
  final List<String> specLicences;

  /// Hidden by the FAL's end (`checks.falHidden`): «مخفي حتى تجديد رخصة فال» in «إعلاناتي», back by itself on the
  /// renewal (the owner, 18 Nov 2026: «hide them and tell him and put a status on them hidden till you renew»).
  final bool falHidden;

  /// True only on a CLOSED advert read by the person who took it (the public detail's `takenByYou`, 25 Nov 2026; the owner:
  /// «the owner and the buyer can still open the advertise»): the page then offers «مراسلة», which opens THEIR chat with the
  /// publisher and never a new one. False for a live advert, for the owner and for anyone else.
  final bool takenByYou;

  /// The publisher verified through نفاذ (`checks.nafathVerified`): read by the moderators' queue only.
  final bool nafathVerified;

  /// The publisher holds the platform's own badge («موثق»; the moderators' queue's `publisherVerified`): read by that queue only, as
  /// [nafathVerified] is. The page a moderator opens for an advert still waiting cannot ask the profile door, which answers a live
  /// advert only, so the seal comes from the row (pathwalk item 50, REVIEW A-50-2). False for every row that did not come from the queue,
  /// and for a queue row from a server that sends none: «not told» draws nothing.
  final bool publisherVerified;

  /// Art. 5 requires disclosing the rights attached to the property,
  /// *including disputes*. [hasDisputes] is the honest switch; [rightsNotes]
  /// is the space to say what.
  bool hasDisputes;
  String rightsNotes;

  /// App-wide sortable `DateTime.now().toString()` stamps.
  final String date;
  String expiresAt;

  PropertyStatus status;
  PropertyDealStatus dealStatus;

  /// The admin's decision trail — admin-owned, never in [toJson].
  String reviewNote;
  String reviewedAt;
  String reviewedBy;

  /// The author's pause switch, independent of [status].
  bool isActive;

  /// TAKEDOWN READ-ONLY: hidden after a report's review and served only to its owner, on their own
  /// list (0384). Read-only there: its detail answers 404 and every write on it is refused.
  final bool takenDown;

  /// WHO TOOK IT (0424): on the owner's own row of a closed ad that a confirmed deal closed, the person and the chat it was
  /// agreed in; null everywhere else. Reader-owned, only «عقاراتي» serves it, never in [toJson].
  final PropertyTaker? taker;

  /// The rating this ad earned its owner (once per property), on the owner's own row; null when none. Never in [toJson].
  final PropertyDealRating? dealRating;

  /// Detail-page opens, counted by the server and served on the property
  /// (`views`) — reader-owned, never in [toJson].
  int views;

  /// The catalogue entry, or `null` for a key this build does not know.
  PropertyTypeSpec? get typeSpec => kPropertyTypes[propertyType];

  /// The Arabic type name, degrading to "عقار" for unknown keys.
  String get typeLabel => typeSpec?.label ?? 'عقار';

  /// The group, derived from the catalogue (never stored separately —
  /// deriving it means the two cannot disagree).
  PropertyGroup get group => typeSpec?.group ?? PropertyGroup.residential;

  PropertyOfferGroup get offerGroup => offerType.group;

  /// A «مطلوب» post that is closed (0570; the owner, 9 Dec 2026: «3-a wanted propterties like wanted goods»): met through the chat,
  /// for good, since nothing else closes one now (the door refuses closing it by hand: `chat_only`). «عقاراتي» offers it «حذف» only:
  /// no edit, no pause, no deal status (the doors refuse its reopening: `wish_met`). Goods' [Listing.wishMet], for a property.
  bool get wishMet => offerGroup == PropertyOfferGroup.wanted && dealStatus == PropertyDealStatus.closed;

  /// Every place value a filter on this listing should match: its city, and
  /// the region that city sits in.
  ///
  /// Written to the Firestore document and queried with `array-contains`,
  /// which is what let ONE indexed field answer both "in الدرعية" and
  /// "in الرياض" — a listing in Diriyah is in the Riyadh region, and two users
  /// who agree about that must not be kept apart by the data model. Commit
  /// `ec2c607` solved the same problem for contractors, requests and goods by
  /// expanding a region into a `whereIn` over its cities; that shape could not
  /// be reused here, because the board ALSO sent `propertyType whereIn` for a
  /// whole group and Firestore caps a query's disjunction combinations at 30 —
  /// الرياض (21 values) × سكني (13 types) is 273 and would be refused.
  ///
  /// Denormalising instead cost nothing that collection had to pay: it was
  /// new, so there was no back catalogue to migrate, and the array replaced
  /// the plain `city` index rather than adding one. Derived here rather than
  /// carried as state so it cannot drift from [city]. The API filters by its
  /// own city and region ids and is sent none of this (`propertyDraftToApi`).
  List<String> get placeTags {
    final String place = city.trim();
    if (place.isEmpty) return const <String>[];
    final String group = AllCities.regionOf(place);
    final String neighbourhood = Districts.tag(place, district);
    return <String>[
      // The city stays first: `fetchSimilar` reads it as the exact-city tag.
      place,
      if (group.isNotEmpty && group != place) group,
      // The district, qualified by its city — see [Districts.tag] for why an
      // unqualified name here would make حي الرياض in الجبيل answer a search
      // for the capital. Absent when the author picked no district, or picked
      // one the vocabulary does not list.
      if (neighbourhood.isNotEmpty &&
          Districts.isDistrictOf(place, district))
        neighbourhood,
    ];
  }

  /// The number to dial: the one typed for the listing, and no other (the owner's answer BC).
  /// Empty means none, and the page draws no contact buttons.
  String get callablePhone => contactPhone.trim();

  bool get hasImages => images.isNotEmpty;
  String? get coverImage => images.isEmpty ? null : images.first;
  bool get hasPin => lat != null && lng != null;

  /// «على السوم» when the price was left unstated.
  bool get priceOnRequest => price <= 0;

  /// Riyals per square metre, for land cards, or `null` when either side is
  /// unstated — or when the type asks no area ([hasAreaQuestion]): a bed's
  /// price is not priced by the metre.
  num? get pricePerMeter {
    if (price <= 0 || area <= 0 || !hasAreaQuestion) return null;
    return price / area;
  }

  /// Whether the form asks this type an area ([PropertyTypeSpec.area]). A
  /// type that has none (a bed, a parking bay, an advertising board) draws no
  /// area even when an older advert holds one, which an edit keeps unseen. A
  /// type this build does not know draws what it holds, as before.
  bool get hasAreaQuestion {
    final PropertyTypeSpec? spec = typeSpec;
    return spec == null || spec.area != null;
  }

  /// Whether the listing's own 60-day run is over. String comparison on the
  /// sortable stamps, exactly like `SponsoredAd.isExpired`; empty never
  /// expires, so legacy-shaped documents fail open rather than vanishing.
  /// Only the device's local `DateTime.toString()` compares right: on the API
  /// build the owner's reader turns the wire's UTC instant into that stamp
  /// (`adEndFromWire`), and the public reader sends '' (a served row is live).
  bool get isExpired {
    final String until = expiresAt.trim();
    if (until.isEmpty) return false;
    return until.compareTo(DateTime.now().toString()) <= 0;
  }

  /// Whether the REGA licence has lapsed. The regulation requires the expiry
  /// displayed and a lapsed licence retires the ad, so this errs the *other*
  /// way from [isExpired]: a licence date we cannot read as a date is treated
  /// as lapsed for anything except `wanted` posts (which carry none).
  bool get isLicenceExpired => isLicenceExpiredAt(DateTime.now());

  /// [isLicenceExpired] at [now].
  bool isLicenceExpiredAt(DateTime now) {
    if (offerGroup == PropertyOfferGroup.wanted) return false;
    final String until = adLicenseExpiry.trim();
    if (until.isEmpty) return true;
    // A bare `YYYY-MM-DD` is the API's shape, Riyadh's date (core's `to_char`), and it lapses at
    // the START of that day IN RIYADH: the instant the server's `ad_license_expiry <= Riyadh's
    // today` turns (`properties_live`, G9's licence check, G12's `licenceLapsed`), as the site's
    // «عقاراتي» reads it (`${d}T00:00:00+03:00`). Read as the PHONE's midnight it lapsed
    // (3 − offset) hours late west of Riyadh, where G9 had already refused the switch the card
    // still offered, and the list read again offered it again (rev22, N-a on RUN-ENDED); east of
    // Riyadh it hid a served row early (c8, 53c). What is left is the phone's clock against the
    // server's. Any other shape is the instant it names.
    final DateTime? end = DateTime.tryParse(_bareDay.hasMatch(until) ? '${until}T00:00:00+03:00' : until);
    if (end == null) return true;
    return !end.isAfter(now);
  }

  static final RegExp _bareDay = RegExp(r'^\d{4}-\d{2}-\d{2}$');

  /// The single definition of "belongs on a public surface right now":
  /// the admin's answer, the author's switch, the deal, the clock, and the
  /// licence — all at once. Strip, board, detail and admin panel all ask this
  /// rather than re-deriving it.
  bool get isLive =>
      status == PropertyStatus.approved &&
      isActive &&
      dealStatus != PropertyDealStatus.closed &&
      !isExpired &&
      // A pin has no expiry to check; the server vouched (see [servedLive]).
      (!isLicenceExpired || (servedLive && adLicenseExpiry.isEmpty));

  bool get isAwaitingReview => status == PropertyStatus.pending;

  /// Free-text search over the fields somebody would actually type, folded
  /// through `normalizeArabic` on both sides. Client-side over pages already
  /// fetched, like every search in this app.
  bool matchesQuery(String query) {
    final String needle = normalizeArabic(query.trim());
    if (needle.isEmpty) return true;
    if (normalizeArabic(title).contains(needle)) return true;
    if (normalizeArabic(description).contains(needle)) return true;
    if (normalizeArabic(city).contains(needle)) return true;
    if (normalizeArabic(district).contains(needle)) return true;
    if (normalizeArabic(typeLabel).contains(needle)) return true;
    if (normalizeArabic(offerType.label).contains(needle)) return true;
    return false;
  }

  /// A MODERATOR'S PAGE, READ AGAIN (pwR5-PQ, review MEDIUM-1). The review page is handed the queue's ROW, which carries what only a moderator
  /// reads: the FAL and the extra licence's numbers, the contact number, and the licence NUMBERS of the specs. The page then reads the advert
  /// again (shown again, or a push), and for a LIVE advert (the «المنشورة» and «الكل» tabs) the only door that answers a moderator is the public
  /// one, whose copy has none of them: the page replaced the row and the numbers vanished. This puts the row's back on that fresh copy, only
  /// where the copy has none (what it HAS — a changed address, a new price — is the newer word), and only the answers the copy names in
  /// [specLicences]. Called on the page's own fresh read, never on a copy the cubit shares.
  void keepModeratorFields(Property row) {
    if (falLicenseNumber.trim().isEmpty) falLicenseNumber = row.falLicenseNumber;
    // The extra licence's number only while the copy still says the advert has one: a row that predates an edit which dropped the licence
    // would otherwise put a stale number back on a page whose own mark says there is none (review NIT 4).
    if (extraLicensed && extraLicenseNumber.trim().isEmpty) extraLicenseNumber = row.extraLicenseNumber;
    if (contactPhone.trim().isEmpty) contactPhone = row.contactPhone;
    for (final String key in specLicences) {
      final Object? answer = row.specs[key];
      if (!specs.containsKey(key) && answer != null) specs[key] = answer;
    }
  }

  /// The document as written at publish time.
  ///
  /// [status] appears only because creation had to state it (the rules pinned
  /// it to `pending`); [reviewNote]/[reviewedAt]/[reviewedBy]/[views] are owned
  /// by the moderator or the server's count and are **not** round-tripped —
  /// writing them back was exactly the write `firestore.rules` refused, and the
  /// API's write takes none of them.
  /// The offer *group* is stored despite being derivable because it was the
  /// Firestore board's always-on equality filter; the rules pinned the pair
  /// together so they could not drift.
  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'title': title,
      'description': description,
      'ownerPhone': ownerPhone,
      'ownerName': ownerName,
      'ownerImageUrl': ownerImageUrl,
      'contactPhone': contactPhone,
      'advertiserRole': advertiserRole.name,
      'propertyType': propertyType,
      'offerType': offerType.name,
      'offerGroup': offerType.group.name,
      // Both derived from `city`, so a listing cannot claim a region its city
      // is not in. `firestore.rules` additionally pinned `city in placeTags`.
      'region': AllCities.regionOf(city),
      'city': city,
      'placeTags': placeTags,
      'district': district,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
      'locationUrl': AskedService.mapsUrlOrEmpty(locationUrl),
      'nationalAddress': nationalAddress,
      'area': area,
      'price': price,
      'priceNegotiable': priceNegotiable,
      'images': images,
      'specs': specs,
      'adLicenseNumber': adLicenseNumber,
      'adLicenseExpiry': adLicenseExpiry,
      'falLicenseNumber': falLicenseNumber,
      'extraLicenseNumber': extraLicenseNumber,
      'hasDisputes': hasDisputes,
      'rightsNotes': rightsNotes,
      'date': date,
      'expiresAt': expiresAt,
      'status': status.name,
      'dealStatus': dealStatus.name,
      'isActive': isActive,
    };
  }

  /// Reads a document back, tolerantly. [id] comes from the snapshot.
  factory Property.fromJson(Map<dynamic, dynamic> e,
      {required String id, List<String?> uploadIds = const <String?>[], bool isCard = false}) {
    final Map<String, dynamic> specs = <String, dynamic>{};
    final dynamic rawSpecs = e['specs'];
    if (rawSpecs is Map) {
      rawSpecs.forEach((dynamic key, dynamic value) {
        specs[asString(key)] = value;
      });
    }
    return Property(
      isCard: isCard,
      id: id,
      title: asString(e['title']),
      description: asString(e['description']),
      ownerPhone: asString(e['ownerPhone']),
      ownerName: asString(e['ownerName']),
      ownerImageUrl: asString(e['ownerImageUrl']),
      ownerRatings: RatingsSummary.tryParse(e['ownerRatings']),
      contactPhone: asString(e['contactPhone']),
      advertiserRole: _roleFrom(e['advertiserRole']),
      // The raw key survives even when this build's catalogue lacks it.
      propertyType: asString(e['propertyType'], fallback: 'apartment'),
      offerType: propertyOfferTypeFrom(e['offerType'], group: e['offerGroup']),
      region: asString(e['region']),
      city: asString(e['city']),
      district: asString(e['district']),
      lat: asNullableNum(e['lat'])?.toDouble(),
      lng: asNullableNum(e['lng'])?.toDouble(),
      servedLive: e['servedLive'] == true,
      locationUrl: AskedService.mapsUrlOrEmpty(asString(e['locationUrl'])),
      nationalAddress: asString(e['nationalAddress']),
      area: asNum(e['area']),
      price: asNum(e['price']),
      priceNegotiable: asBool(e['priceNegotiable']),
      images: asList(e['images'])
          .map((dynamic url) => asString(url))
          .where((String url) => url.isNotEmpty)
          .toList(),
      specs: specs,
      uploadIds: uploadIds,
      adLicenseNumber: asString(e['adLicenseNumber']),
      adLicenseExpiry: asString(e['adLicenseExpiry']),
      falLicenseNumber: asString(e['falLicenseNumber']),
      extraLicenseNumber: asString(e['extraLicenseNumber']),
      adLicenceChecked: e['adLicenceChecked'] == true,
      falVerified: e['falVerified'] == true,
      extraLicensed: e['extraLicensed'] == true,
      specLicences: <String>[for (final dynamic k in asList(e['specLicences'])) if (k is String && k.isNotEmpty) k],
      falHidden: e['falHidden'] == true,
      takenByYou: e['takenByYou'] == true,
      nafathVerified: e['nafathVerified'] == true,
      publisherVerified: e['publisherVerified'] == true,
      hasDisputes: asBool(e['hasDisputes']),
      rightsNotes: asString(e['rightsNotes']),
      date: asString(e['date']),
      expiresAt: asString(e['expiresAt']),
      status: _statusFrom(e['status']),
      dealStatus: _dealStatusFrom(e['dealStatus']),
      reviewNote: asString(e['reviewNote']),
      reviewedAt: asString(e['reviewedAt']),
      reviewedBy: asString(e['reviewedBy']),
      isActive: asBool(e['isActive'], fallback: true),
      views: asNum(e['views']).toInt(),
      takenDown: e['takenDown'] == true,
      taker: PropertyTaker.fromWire(e['taker']),
      dealRating: PropertyDealRating.fromWire(e['dealRating']),
    );
  }
}

/// The name the server gives a person it has no name to show for (core/src/ratings.ts NO_NAME).
const String kNoPersonName = 'أحد المستخدمين';

/// WHO TOOK A CLOSED PROPERTY (0424; owner, 12 Nov 2026: «add the name of the one who took it … then to check the messages press
/// here»). `GET /me/properties`' `taker`: the name as the owner's chat list shows it and the pair's thread. No account id.
class PropertyTaker {
  const PropertyTaker({required this.name, required this.threadId});

  final String name;
  final String threadId;

  /// Null for anything that is not a map with a thread: a row with no taker draws no line rather than a line that opens nothing.
  static PropertyTaker? fromWire(Object? raw) {
    if (raw is! Map) return null;
    final String thread = asString(raw['threadId']).trim();
    if (thread.isEmpty) return null;
    final String name = asString(raw['name']).trim();
    return PropertyTaker(name: name.isEmpty ? kNoPersonName : name, threadId: thread);
  }
}

/// THE RATING A PROPERTY EARNED (owner, 12 Nov 2026: «the client rated you with … based on this property»). `GET /me/properties`'
/// `rating`: one per property, ever, written by the person who took it.
class PropertyDealRating {
  const PropertyDealRating({required this.rate, required this.body, required this.raterName});

  /// 1 to 5, in halves.
  final double rate;

  /// The words, '' when none were written.
  final String body;
  final String raterName;

  /// Null for anything that is not a map with a rate the server could have written (1 to 5).
  static PropertyDealRating? fromWire(Object? raw) {
    if (raw is! Map) return null;
    final num? rate = asNullableNum(raw['rate']);
    if (rate == null || rate < 1 || rate > 5) return null;
    final String name = asString(raw['raterName']).trim();
    return PropertyDealRating(
      rate: rate.toDouble(),
      body: asString(raw['body']).trim(),
      raterName: name.isEmpty ? kNoPersonName : name,
    );
  }
}

/// The admin panel's status selector — same contract as `SponsoredAdFilter`.
enum PropertyFilter {
  all,
  pending,
  approved,
  rejected;

  String get label {
    switch (this) {
      case PropertyFilter.all:
        return 'الكل';
      case PropertyFilter.pending:
        return 'قيد المراجعة';
      case PropertyFilter.approved:
        return 'المنشورة';
      case PropertyFilter.rejected:
        return 'المرفوضة';
    }
  }

  bool matches(PropertyStatus status) {
    switch (this) {
      case PropertyFilter.all:
        return true;
      case PropertyFilter.pending:
        return status == PropertyStatus.pending;
      case PropertyFilter.approved:
        return status == PropertyStatus.approved;
      case PropertyFilter.rejected:
        return status == PropertyStatus.rejected;
    }
  }
}
