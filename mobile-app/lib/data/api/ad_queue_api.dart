// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/sponsored_ad_model.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'queue_tabs.dart';
import 'places_api.dart';
import 'queue_person.dart';
import 'secure_token_store.dart';
import 'sponsored_ads_owner.dart' show AdPhoto, adJsonFromMine, adPhotosFromView;
import 'trades_api.dart';

/// The moderators' queue of sponsored adverts over the API (I10, I11), behind
/// the `elevated` guard: a sign-in not stepped up is refused 403 `forbidden`,
/// reason `not_elevated`. The site's half is `AdQueueApi`
/// (webapp/src/lib/models/adQueueApi.ts).
class AdQueueApi {
  AdQueueApi(this._client, this._places, this._trades);

  factory AdQueueApi.fromEnvironment() =>
      AdQueueApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()), PlacesApi.shared(), TradesApi.shared());

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  /// I10 is unpaged (0327): the oldest fifty waiting, the site's `AD_PAGE`. A
  /// full page says there may be more.
  static const int pageSize = 50;

  /// I11's note: its route's cap, in CODE POINTS (the route's `note` maxLength, Ajv, counts code points): the box that writes it ([CodePointLimit] with a [CodePointCounter]) and [decide]'s cut count in the same unit.
  static const int noteMax = 300;

  /// I10: the adverts waiting, oldest first, each as the card draws it — the
  /// city by the catalogue's name, the publisher by the name I10 gives.
  Future<List<SponsoredAd>> pending() async {
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/admin/ads',
        query: <String, String>{'status': 'pending', 'limit': '$pageSize'}, auth: true);
    return <SponsoredAd>[
      for (final Object? item in json['items'] is List ? json['items'] as List : const <dynamic>[])
        if (item is Map) _fromQueue(Map<String, dynamic>.from(item), names, trades),
    ];
  }

  /// G5: one tab, by status. «قيد المراجعة» is [pending]'s read with a null cursor; the others are
  /// the history, newest changed first, [pageSize] a page, [cursor] the previous page's.
  Future<QueuePage<SponsoredAd>> byTab(QueueTab tab, {String? cursor}) async {
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/admin/ads', query: queueQuery(tab, pageSize, cursor: cursor), auth: true);
    return queuePageFrom<SponsoredAd>(json, (Map<String, dynamic> m) => _fromQueue(m, names, trades));
  }

  static SponsoredAd _fromQueue(Map<String, dynamic> a, PlaceNames names, TradeNames trades) {
    final List<AdPhoto> photos = adPhotosFromView(a['photos']);
    // The publisher is not the bearer here: no phone is stamped, so no page
    // takes a moderator for the ad's author. I10 names them instead.
    // Goods E2b: the district and the maps link, which the advert's page publishes once approved, for the moderator to read first.
    // The district by its catalogue name, or the words typed for a migrated advert (the row holds one or the other, never both).
    final String district = names.districtName(a['districtId']);
    final Map<String, dynamic> m = adJsonFromMine(a, names, trades, photos, phone: '')
      ..['publisherName'] = a['publisherName'] is String ? a['publisherName'] as String : ''
      ..['districtName'] = district.isNotEmpty ? district : (a['districtRaw'] is String ? a['districtRaw'] as String : '')
      ..['locationUrl'] = a['locationUrl'] is String ? a['locationUrl'] as String : '';
    return withQueuePerson(SponsoredAd.fromJson(m, id: '${a['id']}'), a, 'publisher');
  }

  /// I11: the verdict, with the note the publisher reads — trimmed, cut between
  /// characters, none when empty. [runDays] is how long an approval runs, as the property
  /// and goods queues send it (the owner, 25 Nov 2026, pathwalk item 39): sent only with an
  /// approval that gives the advert its run (`SponsoredAd.awaitsItsRun`); none, and the API
  /// takes its default, thirty days (0100), where the run is already held and the server
  /// keeps it (0253). Refused by name: 404 `not_found` (the ad is no longer there to
  /// decide), 403 `forbidden` (no longer stepped up), 409 `conflict` reason `state_changed`.
  ///
  /// [seen] is the status the screen DREW, as the wire says it (`ad.status.name`): the server refuses the press with 409 `conflict` reason
  /// `state_changed` when the row is no longer in it (Q3: nothing is saved, nobody is told). Required, with no default: a caller that forgot
  /// it would compile and overwrite a colleague's decision.
  Future<void> decide(String id, {required bool approve, required String seen, String note = '', int? runDays}) async {
    final String cut = cutTextToCodePoints(note.trim(), noteMax);
    await _client.postJson('/admin/ads/${Uri.encodeComponent(id)}/decision', <String, dynamic>{
      'status': approve ? 'approved' : 'rejected',
      'note': cut.isEmpty ? null : cut,
      if (approve && runDays != null) 'runDays': runDays,
      'seenStatus': seen,
    }, auth: true);
  }
}
