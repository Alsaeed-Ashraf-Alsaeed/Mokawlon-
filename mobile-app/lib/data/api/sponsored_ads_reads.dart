// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/sponsored_ad_model.dart';
import 'api_client.dart';
import 'page.dart' show PageCursor;
import 'places_api.dart';
import 'secure_token_store.dart';
import 'sponsored_ads_owner.dart' show adEndFromWire;
import 'trades_api.dart';

/// Where the public sponsored strip and one advert are READ: the API's I1 and I2. A seam, so a
/// test hands the cubit a store of its own. The admin queue is not here: it is `AdQueueApi`'s.
abstract class SponsoredAdsReads {
  /// Rows fetched per page, so a list of ads scrolls at the same rate as every
  /// other list in the app.
  static const int pageSize = 15;

  /// How many adverts the boards ask for at once: the group they take turns from, one after every
  /// five listings (the owner, 27 Nov 2026). The server's cap is the same thirty (`STRIP_MAX` in
  /// `backend/core/src/ads.ts`): more is refused, so this is the largest group one read can bring.
  static const int groupSize = 30;

  /// The boards' group of live adverts: the API answers what is live, and
  /// [SponsoredCubit.visibleStrip] narrows it again.
  Future<SponsoredAdsPage> fetchStrip();

  /// One advert, by its id — or its slug, or the address the old site gave it — or null when there
  /// is none.
  Future<SponsoredAd?> fetchById(String id);
}

/// I1 and I2 over the wire. The strip is asked as whoever is signed in, and as a guest when nobody
/// is (`authIfSignedIn`): the server leaves out the adverts of a publisher the caller blocked only
/// when it knows who is asking (W-8f), as the board's G1 and G2 do (W-8a, P-22c). One advert is the
/// same for everybody, and is asked unsigned.
class SponsoredAdsApi implements SponsoredAdsReads {
  SponsoredAdsApi(this._client, this._places, this._trades);

  factory SponsoredAdsApi.fromEnvironment() {
    // A token store, or the optional sign-in has no session to read and the strip goes as a guest's.
    final ApiClient client =
        ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return SponsoredAdsApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  /// As many as the boards take turns from. I1 answers only what is live, so it needs no headroom
  /// for a liveness filter.
  static const int stripLimit = SponsoredAdsReads.groupSize;

  @override
  Future<SponsoredAdsPage> fetchStrip() async {
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/ads/strip',
        authIfSignedIn: true, query: <String, Object?>{'limit': '$stripLimit'});
    // I1 answers a bare array, which the client hands back under `value`.
    final Object? rows = json['value'];
    final List<SponsoredAd> ads = (rows is List ? rows : const <dynamic>[])
        .whereType<Map>()
        .map((Map m) => Map<String, dynamic>.from(m))
        .where((Map<String, dynamic> m) => '${m['id'] ?? ''}'.isNotEmpty)
        .map((Map<String, dynamic> m) => SponsoredAd.fromJson(
            adJsonFromPublic(m, names, trades),
            id: '${m['id']}'))
        .toList();
    return SponsoredAdsPage(ads: ads, cursor: null, exhausted: true);
  }

  @override
  Future<SponsoredAd?> fetchById(String id) async {
    if (id.trim().isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    try {
      final Map<String, dynamic> a =
          await _client.getJson('/ads/${Uri.encodeComponent(id.trim())}');
      return SponsoredAd.fromJson(adJsonFromPublic(a, names, trades),
          id: '${a['id']}');
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }
}

/// AD_CARD / AD_DETAIL → the document shape `SponsoredAd.fromJson` reads. One table:
///   cityId → location (the city's name) · tradeIds → services (the catalogue's labels; an id it
///   does not know is dropped) · priceText → price (the model's free text) · images (I2), or the
///   card's coverImage (I1) → images · postedAt → date · expiresAt → the model's stamp
///   ([adEndFromWire], as «إعلاناتي»'s, R22-RN-1) · contactPhone: '' ALWAYS — neither
///   read draws a way to reach the advertiser outside the app (owner, 10 Nov 2026: contact is
///   through the app), the server stopped sending the number on I2 (S3b), and one that still does
///   is not read: the owner's own number is the owner's read's (`sponsored_ads_owner.dart`) ·
///   status approved and running: I1 and I2 serve only what is live · publisherName: the display name
///   the API gives (0518; the owner, 25 Nov 2026, item 37: «the advertiser's real display name
///   everywhere»), '' for an account with none · publisherPhone, publisherImageUrl: '' — the API
///   names no phone, account or picture on a public advert (the owner's answer BC, which only the
///   name overrides).
Map<String, dynamic> adJsonFromPublic(
    Map<String, dynamic> a, PlaceNames names, TradeNames trades) {
  final List<String> services = <String>[];
  for (final Object? id
      in (a['tradeIds'] is List ? a['tradeIds'] as List : const <dynamic>[])) {
    final String? label = id is num ? trades.labels[id.toInt()] : null;
    if (label != null && !services.contains(label)) services.add(label);
  }
  final Object? cover = a['coverImage'];
  final List<String> images = a['images'] is List
      ? <String>[
          for (final Object? u in a['images'] as List)
            if (u is String && u.isNotEmpty) u
        ]
      : <String>[if (cover is String && cover.isNotEmpty) cover];
  return <String, dynamic>{
    'title': a['title'] ?? '',
    'details': a['details'] ?? '',
    'kind': a['kind'] ?? '',
    'contactPhone': '',
    'location': names.cityName(a['cityId']),
    'services': services,
    'price': a['priceText'] ?? '',
    'images': images,
    'date': a['postedAt'] ?? '',
    'expiresAt': adEndFromWire(a['expiresAt']),
    'status': 'approved',
    'isActive': true,
    'publisherPhone': '',
    'publisherName': a['publisherName'] is String ? (a['publisherName'] as String).trim() : '',
    'publisherImageUrl': '',
    'views': 0,
  };
}

/// One page of announcements plus the cursor needed to ask for the next one.
///
/// The cursor is handed back to the caller rather than cached in a field on the
/// service: two screens sharing one cursor trample each other and produce
/// skipped or duplicated pages. The boards' group and the admin panel are alive at the same
/// time and walk this same collection at different speeds, so they must each
/// hold their own position.
class SponsoredAdsPage {
  const SponsoredAdsPage({
    required this.ads,
    required this.cursor,
    required this.exhausted,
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
