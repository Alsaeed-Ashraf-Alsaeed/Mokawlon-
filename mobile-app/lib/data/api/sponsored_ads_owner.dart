// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/sponsored_ad_model.dart';
import 'sponsored_ads_reads.dart' show SponsoredAdsPage;
import 'api_client.dart';
import 'page.dart';
import 'photo_uploads.dart' show dropRepeatedAddresses;
import 'places_api.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// The publisher's OWN announcements (H4f-2): the list «إعلاناتي» and one of
/// them whole, for the edit form — every state, and on the API each
/// photograph's upload. The shape `ListingsOwnerReads` set.
abstract class SponsoredAdsOwnerReads {
  /// «إعلاناتي», newest first. [phone] is not sent: the API knows the
  /// publisher from the bearer.
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {PageCursor? startAfter, int? limit});

  /// One of mine, whole, with each photograph's upload
  /// (`SponsoredAd.uploadIds`). Null when it is not mine. [phone] is the
  /// signed-in publisher's, stamped on the row as its publisher — the API
  /// withholds it, and the pages decide "is this mine" by it (H4h-1b).
  Future<SponsoredAd?> fetchMineDetail(String id, {required String phone});
}

/// I8 and I9 over the wire, as the signed-in publisher.
class SponsoredAdsOwnerApi implements SponsoredAdsOwnerReads {
  SponsoredAdsOwnerApi(this._client, this._places, this._trades);

  factory SponsoredAdsOwnerApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return SponsoredAdsOwnerApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  /// One page of I8, newest first; [ownerNextCursor] names the next (MINE-CURSOR).
  static const int pageLimit = 50;

  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {PageCursor? startAfter, int? limit}) async {
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json =
        await readOwnerPage(_client, '/me/ads', limit ?? pageLimit, startAfter);
    final List<dynamic> raw = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final List<SponsoredAd> items = raw
        .whereType<Map>()
        .map((Map m) => Map<String, dynamic>.from(m))
        .map((Map<String, dynamic> m) => _fromView(m, names, trades, phone))
        .toList();
    final PageCursor? next = ownerNextCursor(json);
    return SponsoredAdsPage(ads: items, cursor: next, exhausted: next == null);
  }

  @override
  Future<SponsoredAd?> fetchMineDetail(String id, {required String phone}) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    try {
      return _fromView(await _client.getJson('/me/ads/${Uri.encodeComponent(id)}', auth: true), names, trades, phone);
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  static SponsoredAd _fromView(Map<String, dynamic> a, PlaceNames names, TradeNames trades, String phone) {
    // One entry per photograph a save will keep: a migrated address the row
    // holds twice is shown once (H4i).
    final List<AdPhoto> photos = dropRepeatedAddresses(adPhotosFromView(a['photos']),
        url: (AdPhoto p) => p.url, uploadId: (AdPhoto p) => p.uploadId);
    return SponsoredAd.fromJson(adJsonFromMine(a, names, trades, photos, phone: phone), id: '${a['id']}',
        uploadIds: <String?>[for (final AdPhoto p in photos) p.uploadId]);
  }
}

/// A photograph on the wire, in either shape: `{uploadId, url}` since H4f-1,
/// the bare address before it — a build meeting an older server still reads.
class AdPhoto {
  const AdPhoto(this.url, this.uploadId);
  final String url;
  final String? uploadId;
}

List<AdPhoto> adPhotosFromView(Object? raw) => raw is List
    ? <AdPhoto>[
        for (final Object? p in raw)
          if (p is String && p.isNotEmpty) AdPhoto(p, null)
          else if (p is Map && p['url'] is String) AdPhoto(p['url'] as String, p['uploadId'] is String ? p['uploadId'] as String : null),
      ]
    : const <AdPhoto>[];

/// AD_VIEW → the document shape `SponsoredAd.fromJson` reads. One table:
///   kind as is · cityId → location (the city's name) · tradeIds → services
///   (the catalogue's labels; an id it does not know is dropped) · priceText →
///   price (the model's free text) · photos → images · postedAt → date ·
///   status, reviewNote, isActive from the wire · expiresAt → the model's
///   stamp ([adEndFromWire]) · publisherPhone: the bearer's own, stamped from
///   [phone] · publisherName: the caller's own display name, which the API gives on their own list and read (0518; the
///   owner, 25 Nov 2026, item 37), '' when the account has none · publisherImageUrl: withheld by the API, '' here.
Map<String, dynamic> adJsonFromMine(Map<String, dynamic> a, PlaceNames names, TradeNames trades, List<AdPhoto> photos,
    {required String phone}) {
  final List<String> services = <String>[];
  for (final Object? id in (a['tradeIds'] is List ? a['tradeIds'] as List : const <dynamic>[])) {
    final String? label = id is num ? trades.labels[id.toInt()] : null;
    if (label != null && !services.contains(label)) services.add(label);
  }
  return <String, dynamic>{
    'title': a['title'] ?? '',
    'details': a['details'] ?? '',
    'kind': a['kind'] ?? '',
    'contactPhone': a['contactPhone'] ?? '',
    'location': names.cityName(a['cityId']),
    'services': services,
    'price': a['priceText'] ?? '',
    'images': <String>[for (final AdPhoto p in photos) p.url],
    'date': a['postedAt'] ?? '',
    'expiresAt': adEndFromWire(a['expiresAt']),
    'status': a['status'] ?? 'pending',
    'reviewNote': a['reviewNote'] ?? '',
    'isActive': a['isActive'] == true,
    // THE PUBLISHER IS THE BEARER (rev, H4h-1 H1): `/me/ads` answers only theirs, and every
    // page decides "is this mine" by this phone — left empty, the publisher was a stranger on their
    // own announcement. See `listingJsonFromMine`.
    'publisherPhone': phone,
    'publisherName': a['publisherName'] is String ? (a['publisherName'] as String).trim() : '',
    'publisherImageUrl': '',
    // The publisher's own count (I9, VIEW-COUNTS, 6 Nov 2026); the public I2 never serves it.
    'views': a['views'] is num ? a['views'] : 0,
    // TAKEDOWN READ-ONLY (0384): only a true is one; a list from before it names none.
    'takenDown': a['takenDown'] == true,
  };
}

/// The run's end as [SponsoredAd.isExpired] compares it, and
/// `Property.isExpired` (the owner's properties, R22-RN-3): the device's local
/// `DateTime.toString()`, the shape every stamp the app writes has. The wire
/// sends an ISO instant in UTC ('2026-10-31T09:00:00.000Z'), and compared as
/// it came, a 'T' sorts after the ' ' of the local "now" — so a run that ended
/// earlier that UTC day read as still going until it was over — and the hours
/// were UTC's. Null, none: '' (never ends). One that does not parse is kept as
/// it came, as the model keeps a stored one.
String adEndFromWire(Object? raw) {
  if (raw is! String || raw.trim().isEmpty) return '';
  return DateTime.tryParse(raw)?.toLocal().toString() ?? raw;
}
