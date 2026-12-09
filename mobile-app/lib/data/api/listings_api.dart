// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../listings/market_ranges.dart';
import '../marketplace/listing_schema.dart';
import '../models/listing_model.dart';
import '../../data.dart';
import 'api_client.dart';
import 'listings_reads.dart';
import 'page.dart';
import 'places_api.dart';
import 'secure_token_store.dart';

/// The marketplace's public reads against the API (H1 board, H2 strip, H3
/// detail), answering the SAME `ListingsPage` and `Listing` the cubit and the
/// widgets already take.
///
/// The API and the model disagree on names and shapes (the model grew up on
/// Firestore documents), so every row passes through [listingJsonFromApi]
/// before `Listing.fromJson`; the table in that function is the whole
/// contract. `exhausted` is the ABSENCE of `nextCursor` — the server's
/// verdict — and the cursor is carried back opaquely, never read.
///
/// The board and the strip go as whoever is signed in ([ApiClient.getJson]'s
/// `authIfSignedIn`), as the property board's do: they leave out the sellers the
/// caller blocked, and only a signed request says who that is (rev22's F-1 on
/// REPORT-BY-CONTENT-app). A guest asks as nobody.
class ListingsApi implements ListingsReads {
  ListingsApi(this._client, this._places);

  factory ListingsApi.fromEnvironment() {
    // A token store, or the optional sign-in has no session to read and every read goes as a guest
    // (the store_choices pin caught this one built without it).
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return ListingsApi(client, PlacesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;

  static const int pageSize = 15;
  static const int stripSize = 6;

  @override
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    ListingCondition? condition,
    MarketRanges ranges = MarketRanges.none,
    PageCursor? startAfter,
    int? limit,
  }) async {
    final PlaceNames names = await _places.catalogue();
    // The normalisation done FIRST (53b fix, c8): the
    // «الكل» sentinel and whitespace are "no place", never a name to look up.
    final String wanted = AllCities.placeOrNull(place) ?? '';
    // The picker speaks names; the API takes ids. A region's own row filters
    // with `region=` (every city in it) while no district is picked; a city with
    // `city=`; a district only under its city — a region's own row included,
    // which is the seat city its districts hang on («الرياض» + «العليا»: `city=` and
    // `district=`, never `region=` with the district dropped, which listed the whole
    // province under a district's name; pathwalk F66, as the property board).
    final int? cityId = wanted.isEmpty ? null : names.cityId(wanted);
    // A place the catalogue does not know matches NOTHING — what the Firestore
    // board did with an unknown tag — never the whole board with the clause dropped.
    if (wanted.isNotEmpty && cityId == null) return ListingsPage.end;
    final int? districtId = cityId == null || district.isEmpty ? null : names.districtId(cityId, district);
    final bool region = cityId != null && names.isRegion(cityId) && districtId == null;
    final Map<String, dynamic> json = await _client.getJson('/listings', authIfSignedIn: true, query: <String, Object?>{
      'offerGroup': offerGroup.name,
      if (cityId != null) region ? 'region' : 'city': '$cityId',
      if (districtId != null) 'district': '$districtId',
      // One key is `category`; a whole group is `categories`, repeated — the
      // server narrows, never the page (53b fix, c8: a group filter that
      // narrowed on the phone was a scan of the whole board).
      if (categories.length == 1) 'category': categories.first,
      if (categories.length > 1) 'categories': categories.toList(),
      // The since-window is a bare local date (see PostedSince.cutoff); the
      // API wants a date-time, so it is sent as that day's midnight in Riyadh.
      if (postedAfter != null && postedAfter.isNotEmpty) 'postedAfter': '${postedAfter}T00:00:00+03:00',
      'sort': _sortWord(sort),
      // «الحالة» and the «المزيد» set, under every order, as the site's board sends them. No floor
      // under a price order any more: a listing «السعر عند الطلب» is the order's tail, as on the
      // site, not left out. The condition's wire word is its name (core's LISTING_CONDITIONS).
      if (condition != null) 'condition': condition.name,
      ...ranges.query,
      if (startAfter != null) 'cursor': '${startAfter.token}',
      'limit': '${limit ?? pageSize}',
    });
    return _page(json, names);
  }

  @override
  Future<ListingsPage> fetchStrip({int? limit}) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/listings/strip', authIfSignedIn: true, query: <String, Object?>{'limit': '${limit ?? stripSize}'});
    // The strip is a bare array: one page, no cursor, nothing behind it.
    final List<dynamic> items = json['value'] is List ? json['value'] as List : const <dynamic>[];
    return ListingsPage(listings: _rows(items, names), cursor: null, exhausted: true);
  }

  @override
  Future<Listing?> fetchOne(String id) => _detail(id);

  /// The API resolves the old marketplace address itself (a 301 the client
  /// follows), so the legacy read is the same call.
  @override
  Future<Listing?> fetchByLegacySlug(String slug) => _detail(slug);

  Future<Listing?> _detail(String slugOrId) async {
    if (slugOrId.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      // As whoever asks (goods P1b; the owner, 9 Dec 2026: «4-a»): a CLOSED good (sold, rented, or a wish met) opens for its owner and
      // for each person who took it, and for nobody else, as a closed property has since 25 Nov 2026, so a signed-in reader sends their
      // token. A guest, or a build with no token store, reads as before.
      final Map<String, dynamic> json = await _client.getJson('/listings/${Uri.encodeComponent(slugOrId)}', authIfSignedIn: true);
      return Listing.fromJson(listingJsonFromApi(json, names), id: '${json['id']}');
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  ListingsPage _page(Map<String, dynamic> json, PlaceNames names) {
    final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final dynamic next = json['nextCursor'];
    return ListingsPage(
      listings: _rows(items, names),
      cursor: next is String && next.isNotEmpty ? PageCursor(next) : null,
      exhausted: next is! String || next.isEmpty,
    );
  }

  List<Listing> _rows(List<dynamic> items, PlaceNames names) => items
      .whereType<Map>()
      .map((Map m) => Map<String, dynamic>.from(m))
      .where((Map<String, dynamic> m) => m['id'] is String && (m['id'] as String).isNotEmpty)
      .map((Map<String, dynamic> m) => Listing.fromJson(listingJsonFromApi(m, names), id: m['id'] as String, isCard: true))
      .toList();

  static String _sortWord(ListingSort sort) {
    switch (sort) {
      case ListingSort.newest:
        return 'newest';
      case ListingSort.oldest:
        return 'oldest';
      case ListingSort.cheapest:
        return 'priceAsc';
      case ListingSort.dearest:
        return 'priceDesc';
    }
  }
}

/// The API's condition words → the model's wire words. `isNew` is the one
/// the two spell differently (Dart cannot name an enum member `new`; the
/// model's wire word, from the Firestore documents, is `new`). `unstated` and null are the model's ''.
const Map<String, String> _conditionWord = <String, String>{
  'isNew': 'new', 'likeNew': 'likeNew', 'used': 'used', 'refurbished': 'refurbished', 'scrap': 'scrap',
};

/// An API card or detail → the document shape `Listing.fromJson` reads.
///
/// One table, kept in this order: the API name → the model's key.
///   categoryKey → category · postedAt → date (ISO, kept as is) ·
///   unitKey ?? unitRaw → unit · coverImage → images[0] (detail: images) ·
///   cityId/regionId/districtId → names from the catalogue (districtRaw when
///   the district is not catalogued) · price/quantity/minOrder null → 0 (the
///   model's "unstated") · condition isNew → new · status/isActive: a public
///   row is approved and active, or it would not be served · expiresAt '':
///   the server's `listings_live` already dropped the expired ·
///   owner*: withheld by the API, '' here (the detail page reads contactPhone), except the detail's
///   sellerName and sellerImageUrl (S-C3) → ownerName and ownerImageUrl: the seller as the profile the
///   page's seller line opens shows them; a board's card carries neither · takenByYou: the detail's
///   own word, true only on a closed good read by a person who took it (goods P1b); false elsewhere.
Map<String, dynamic> listingJsonFromApi(Map<String, dynamic> a, PlaceNames names) {
  final String? cover = a['coverImage'] is String ? a['coverImage'] as String : null;
  final List<String> images = a['images'] is List
      ? (a['images'] as List).whereType<String>().toList()
      : <String>[if (cover != null && cover.isNotEmpty) cover];
  final String districtName = names.districtName(a['districtId']);
  return <String, dynamic>{
    'title': a['title'] ?? '',
    'description': a['description'] ?? '',
    'category': a['categoryKey'] ?? '',
    'offerType': a['offerType'] ?? '',
    'offerGroup': a['offerGroup'] ?? '',
    'condition': _conditionWord[a['condition']] ?? '',
    'brand': a['brand'] ?? '',
    'model': a['model'] ?? '',
    'quantity': a['quantity'] ?? 0,
    'minOrder': a['minOrder'] ?? 0,
    'unit': a['unitKey'] ?? a['unitRaw'] ?? '',
    'price': a['price'] ?? 0,
    'priceText': a['priceText'] ?? '',
    'priceUnit': a['priceUnit'] ?? '',
    'priceNegotiable': a['priceNegotiable'] == true,
    'vatIncluded': a['vatIncluded'] == true,
    'region': names.regionName(a['regionId']),
    'city': names.cityName(a['cityId']),
    'district': districtName.isNotEmpty ? districtName : (a['districtRaw'] ?? ''),
    'locationUrl': a['locationUrl'] ?? '',
    'deliveryScope': a['deliveryScope'] ?? '',
    'deliveryAvailable': a['deliveryAvailable'] == true,
    'images': images,
    'specs': a['specs'] is Map ? Map<String, dynamic>.from(a['specs'] as Map) : <String, dynamic>{},
    // A card's operator answer (goods B3c: CARD_COLUMNS' `rent_operator`): a card has no specs, and its «مع مشغّل» comes from here.
    'operatorAnswer': a['rentOperator'] ?? '',
    'date': a['postedAt'] ?? '',
    'expiresAt': '',
    'status': 'approved',
    'isActive': true,
    'dealStatus': a['dealStatus'] ?? 'available',
    // A CLOSED good read by a person who took it (the detail's own word, goods P1b): its «مراسلة» opens their chat with the seller.
    'takenByYou': a['takenByYou'] == true,
    'contactPhone': a['contactPhone'] ?? '',
    'ownerPhone': '',
    'ownerName': a['sellerName'] is String ? a['sellerName'] : '',
    'ownerImageUrl': a['sellerImageUrl'] is String ? a['sellerImageUrl'] : '',
    // The seller's ratings card (14 Nov 2026), the detail's alone: a board's card carries none, and the page draws no stars.
    'ownerRatings': a['sellerRatings'],
    // H2 (VIEW-COUNTS, 6 Nov 2026) and the owner's H4a serve the count; a board card (H1) does not.
    'views': a['views'] is num ? a['views'] : 0,
  };
}
