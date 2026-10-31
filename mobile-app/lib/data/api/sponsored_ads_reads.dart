// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/sponsored_ad_model.dart';
import '../web_services/users_firestore/sponsored_ads_firestore.dart' show SponsoredAdsFirestore, SponsoredAdsPage;
import 'api_client.dart';
import 'places_api.dart';
import 'secure_token_store.dart';
import 'sponsored_ads_owner.dart' show adEndFromWire;
import 'trades_api.dart';

/// Where the public sponsored strip and one advert are READ: Firestore until the read flip, the
/// API's I1 and I2 on an API build — chosen by the cubit, as its writes are. The admin queue is not
/// here: it still reads Firestore on both builds, until the admin port.
abstract class SponsoredAdsReads {
  /// The home strip's candidates. Firestore answers a page of approved documents, which
  /// [SponsoredCubit.visibleStrip] narrows to what is live; the API answers what is live.
  Future<SponsoredAdsPage> fetchStrip();

  /// One advert, by its id — or, on the API, its slug or the address the old site gave it — or
  /// null when there is none.
  Future<SponsoredAd?> fetchById(String id);

  /// Whether a strip card is the whole advert. A Firestore document is; an I1 card carries no
  /// contact number and one photograph, so the strip asks I2 before it opens the page.
  bool get cardsAreWhole;

  /// Whether this store counts an advert's views. Firestore does (a field on the document); the
  /// new backend has no route for it yet, so nothing is sent and nothing is marked as counted.
  bool get countsViews;
}

/// I1 and I2 over the wire. The strip is asked as whoever is signed in, and as a guest when nobody
/// is (`authIfSignedIn`): the server leaves out the adverts of a publisher the caller blocked only
/// when it knows who is asking (W-8f), as the board's G1 and G2 do (W-8a, P-22c). One advert is the
/// same for everybody, and is asked unsigned.
class SponsoredAdsApi implements SponsoredAdsReads {
  SponsoredAdsApi(this._client, this._places, this._trades);

  factory SponsoredAdsApi.fromEnvironment() {
    // A token store, or the optional sign-in has no session to read and the strip goes as a guest's.
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return SponsoredAdsApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  /// As many as the carousel shows. I1 answers only what is live, so it needs none of the headroom
  /// Firestore's page buys for the liveness filter.
  static const int stripLimit = SponsoredAdsFirestore.stripSize;

  @override
  bool get cardsAreWhole => false;

  @override
  bool get countsViews => false;

  @override
  Future<SponsoredAdsPage> fetchStrip() async {
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/ads/strip', authIfSignedIn: true, query: <String, Object?>{'limit': '$stripLimit'});
    // I1 answers a bare array, which the client hands back under `value`.
    final Object? rows = json['value'];
    final List<SponsoredAd> ads = (rows is List ? rows : const <dynamic>[])
        .whereType<Map>()
        .map((Map m) => Map<String, dynamic>.from(m))
        .where((Map<String, dynamic> m) => '${m['id'] ?? ''}'.isNotEmpty)
        .map((Map<String, dynamic> m) => SponsoredAd.fromJson(adJsonFromPublic(m, names, trades), id: '${m['id']}'))
        .toList();
    return SponsoredAdsPage(ads: ads, cursor: null, exhausted: true);
  }

  @override
  Future<SponsoredAd?> fetchById(String id) async {
    if (id.trim().isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    try {
      final Map<String, dynamic> a = await _client.getJson('/ads/${Uri.encodeComponent(id.trim())}');
      return SponsoredAd.fromJson(adJsonFromPublic(a, names, trades), id: '${a['id']}');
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
///   ([adEndFromWire], as «إعلاناتي»'s, R22-RN-1) · contactPhone (I2; '' on a
///   card) · status approved and running: I1 and I2 serve only what is live · publisherPhone,
///   publisherName, publisherImageUrl: '' — the API names no publisher on a public advert (the
///   owner's answer BC: no publisher card, only the number typed).
Map<String, dynamic> adJsonFromPublic(Map<String, dynamic> a, PlaceNames names, TradeNames trades) {
  final List<String> services = <String>[];
  for (final Object? id in (a['tradeIds'] is List ? a['tradeIds'] as List : const <dynamic>[])) {
    final String? label = id is num ? trades.labels[id.toInt()] : null;
    if (label != null && !services.contains(label)) services.add(label);
  }
  final Object? cover = a['coverImage'];
  final List<String> images = a['images'] is List
      ? <String>[for (final Object? u in a['images'] as List) if (u is String && u.isNotEmpty) u]
      : <String>[if (cover is String && cover.isNotEmpty) cover];
  return <String, dynamic>{
    'title': a['title'] ?? '',
    'details': a['details'] ?? '',
    'kind': a['kind'] ?? '',
    'contactPhone': a['contactPhone'] ?? '',
    'location': names.cityName(a['cityId']),
    'services': services,
    'price': a['priceText'] ?? '',
    'images': images,
    'date': a['postedAt'] ?? '',
    'expiresAt': adEndFromWire(a['expiresAt']),
    'status': 'approved',
    'isActive': true,
    'publisherPhone': '',
    'publisherName': '',
    'publisherImageUrl': '',
    'views': 0,
  };
}
