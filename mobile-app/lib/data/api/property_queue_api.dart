// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/property_model.dart';
import '../properties/property_schema.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'queue_tabs.dart';
import 'places_api.dart';
import 'properties_api.dart' show propertyJsonFromApi;
import 'property_queue_filter.dart';
import 'queue_person.dart';
import 'saved_remote.dart' show isApiId;
import 'secure_token_store.dart';

/// The moderators' queue of property advertisements over the API (G13, G14),
/// behind the `elevated` guard: a sign-in not stepped up is refused 403
/// `forbidden`, reason `not_elevated`. The site's half is `PropertyQueueApi`
/// (webapp/src/lib/models/propertyQueueApi.ts).
class PropertyQueueApi {
  PropertyQueueApi(this._client, this._places);

  factory PropertyQueueApi.fromEnvironment() =>
      PropertyQueueApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()), PlacesApi.shared());

  final ApiClient _client;
  final PlacesApi _places;

  /// G13 is unpaged (0327): the oldest fifty waiting, the site's page. A full
  /// page says there may be more.
  static const int pageSize = 50;

  /// G14's note: its route's cap, in CODE POINTS (the route's `note` maxLength, Ajv, counts code points): the box that writes it ([CodePointLimit] with a [CodePointCounter]) and [decide]'s cut count in the same unit.
  static const int noteMax = 300;

  /// G13: the advertisements waiting, oldest first, each as the card draws it,
  /// with the compliance facts the review checks — the city and district by
  /// the catalogue's names, the advertiser by the name G13 gives, the number
  /// the advertisement publishes, the licence, the فال number, a disputed
  /// right. G13 sends no account phone of the owner's and none is stamped, so
  /// no page takes the moderator for the owner.
  Future<List<Property>> pending() async => (await search(const PropertyQueueFilter())).items;

  /// G13 narrowed and ordered by [filter] (b1f86760, PENDING ONLY): the fifty it answers, and how
  /// many pending advertisements match — at most a thousand, [PropertyQueuePage.totalCapped] past
  /// it. The default filter asks exactly what [pending] always asked, `status` and `limit` alone.
  /// A filter with a [PropertyQueueFilter.problem] is the caller's to stop: it is refused here, as
  /// 400 `validation_failed`, never sent. G13's own refusals of one are 400s with their codes,
  /// `validation_failed` and `bad_range`.
  Future<PropertyQueuePage<Property>> search(PropertyQueueFilter filter) async {
    if (filter.problem != null) throw const ApiException(400, 'validation_failed');
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/admin/properties',
        query: <String, String>{'status': 'pending', 'limit': '$pageSize', ...filter.toQuery()}, auth: true);
    final Object? total = json['total'];
    return PropertyQueuePage<Property>(
      <Property>[
        for (final Object? item in json['items'] is List ? json['items'] as List : const <dynamic>[])
          if (item is Map) _fromQueue(Map<String, dynamic>.from(item), names),
      ],
      total: total is int && total >= 0 ? total : null,
      totalCapped: json['totalCapped'] == true,
    );
  }

  /// The places catalogue the queue reads its rows by: the filter sheet maps a picked place to
  /// G13's ids through it, as the board does.
  Future<PlaceNames> places() => _places.catalogue();

  /// G5: one tab, by status. «قيد المراجعة» is [pending]'s read with a null cursor; the others are
  /// the history, newest changed first, [pageSize] a page, [cursor] the previous page's.
  Future<QueuePage<Property>> byTab(QueueTab tab, {String? cursor}) async {
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/admin/properties', query: queueQuery(tab, pageSize, cursor: cursor), auth: true);
    return queuePageFrom<Property>(json, (Map<String, dynamic> m) => _fromQueue(m, names));
  }

  /// PQ-NIT3: ONE advertisement as the tabs read it, by id, any status, numbers and all, so the moderator's review page reads it again as it is
  /// NOW (`GET /admin/properties/:id`). Null when the server has none: 404 (gone, or an older server with no such door), or an id that is not
  /// the API's. A refusal (403 when the step-up lapsed) or no connection is thrown, as every read here.
  Future<Property?> one(String id) async {
    if (!isApiId(id)) return null;
    final PlaceNames names = await _places.catalogue();
    try {
      return _fromQueue(await _client.getJson('/admin/properties/${Uri.encodeComponent(id)}', auth: true), names);
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  static Property _fromQueue(Map<String, dynamic> a, PlaceNames names) {
    final Map<String, dynamic> doc = propertyJsonFromApi(<String, dynamic>{...a, 'images': a['photos']}, names)
      ..['status'] = a['status'] ?? 'pending'
      ..['isActive'] = true
      ..['servedLive'] = false
      ..['reviewNote'] = a['reviewNote'] ?? ''
      ..['ownerName'] = a['ownerName'] is String ? a['ownerName'] as String : ''
      // The publisher's platform badge (item 50): the row's own word, because the page a moderator opens for an advert still waiting cannot ask the
      // profile door. A server that sends none (an older one) reads as no badge, never an error.
      ..['publisherVerified'] = a['publisherVerified'] == true;
    // The server's word on the licence, not the device's clock: a lapse G13
    // reports reads as one here (an empty expiry is lapsed to the model), and
    // so does a licence with no expiry, as the site's row has it.
    if (a['licenceLapsed'] == true || a['adLicenseExpiry'] is! String) doc['adLicenseExpiry'] = '';
    // 0484: what the publisher checks say, for the moderator who decides: نفاذ, the ad licence at REGA, the FAL.
    final Object? checks = a['checks'];
    if (checks is Map) {
      doc['adLicenceChecked'] = checks['adLicenceChecked'] == true;
      doc['falVerified'] = checks['falVerified'] == true;
      doc['falHidden'] = checks['falHidden'] == true;
      doc['nafathVerified'] = checks['nafathVerified'] == true;
    }
    return withQueuePerson(Property.fromJson(doc, id: '${a['id']}'), a, 'owner');
  }

  /// G14: an approval for its run, which G14 counts from the decision; a
  /// refusal with the note the owner reads — trimmed, cut between characters
  /// within the route's cap, none when empty, as the Firebase page allowed and
  /// the site allows (the owner is then told it was not accepted and may edit
  /// it). Refused by name: 404 `not_found` (no longer there to decide), 403
  /// `forbidden` (no longer stepped up), 409 `conflict` reason `state_changed`.
  ///
  /// [seen] is the status the screen DREW, as the wire says it (`property.status.name`): the server refuses the press with 409 `conflict` reason
  /// `state_changed` when the row is no longer in it (Q3: nothing is saved, nobody is told). Required, with no default: a caller that forgot
  /// it would compile and overwrite a colleague's decision.
  Future<void> decide(String id,
      {required bool approve, required String seen, int runDays = kPropertyDurationDays, String note = ''}) async {
    final String cut = cutTextToCodePoints(note.trim(), noteMax);
    await _client.postJson(
        '/admin/properties/${Uri.encodeComponent(id)}/decision',
        approve
            ? <String, dynamic>{'status': 'approved', 'runDays': runDays, 'seenStatus': seen}
            : <String, dynamic>{'status': 'rejected', 'note': cut.isEmpty ? null : cut, 'seenStatus': seen},
        auth: true);
  }
}
