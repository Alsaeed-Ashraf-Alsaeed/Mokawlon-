// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../text_cut.dart';
import 'api_client.dart';
import 'queue_tabs.dart';
import 'places_api.dart';
import 'requests_api.dart' show requestJsonFromBoard;
import 'queue_person.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// The moderators' queue of projects over the API (D20, D21), behind the
/// `elevated` guard: a sign-in not stepped up is refused 403 `forbidden`,
/// reason `not_elevated`. The site's half is `ProjectQueueApi`
/// (webapp/src/lib/models/projectQueueApi.ts).
class RequestQueueApi {
  RequestQueueApi(this._client, this._places, this._trades);

  factory RequestQueueApi.fromEnvironment() => RequestQueueApi(
      ApiClient.fromEnvironment(tokens: SecureTokenStore()), PlacesApi.shared(), TradesApi.shared());

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  /// D20 is unpaged (0327): the oldest fifty waiting, the site's
  /// `PROJECT_PAGE`. A full page says there may be more.
  static const int pageSize = 50;

  /// D21's note: the column's own cap (0040), and the site's
  /// `PROJECT_NOTE_MAX`, which is also the route's `note` maxLength, in CODE POINTS (the route's `note` maxLength, Ajv, counts code points): the box that writes it ([CodePointLimit] with a [CodePointCounter]) and [decide]'s cut count in the same unit.
  static const int noteMax = 500;

  /// D20: the projects waiting, oldest first, each as the card draws it — the
  /// city by the catalogue's name, the trades by its labels, both galleries,
  /// the customer by the name D20 gives, and the previous refusal's note. D20
  /// sends no phone of the customer's and none is stamped, so no page takes
  /// the moderator for the customer.
  Future<List<AskedService>> pending() async {
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/admin/requests',
        query: <String, String>{'status': 'pending', 'limit': '$pageSize'}, auth: true);
    return <AskedService>[
      for (final Object? item in json['items'] is List ? json['items'] as List : const <dynamic>[])
        if (item is Map) _fromQueue(Map<String, dynamic>.from(item), names, trades),
    ];
  }

  /// G5: one tab, by status. «قيد المراجعة» is [pending]'s read with a null cursor; the others are
  /// the history, newest changed first, [pageSize] a page, [cursor] the previous page's.
  Future<QueuePage<AskedService>> byTab(QueueTab tab, {String? cursor}) async {
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json =
        await _client.getJson('/admin/requests', query: queueQuery(tab, pageSize, cursor: cursor), auth: true);
    return queuePageFrom<AskedService>(json, (Map<String, dynamic> m) => _fromQueue(m, names, trades));
  }

  static AskedService _fromQueue(Map<String, dynamic> a, PlaceNames names, TradeNames trades) {
    // The board's reader, fed D20's names for the same fields: its trades are
    // `tradeIds`, its day `postedAt` (a waiting project has no publication).
    final Map<String, dynamic> doc =
        requestJsonFromBoard(<String, dynamic>{...a, 'trades': a['tradeIds'], 'publishedAt': a['postedAt']}, names, trades)
          ..['status'] = a['status'] is String ? a['status'] as String : 'pending'
          ..['reviewNote'] = a['reviewNote'] is String ? a['reviewNote'] as String : ''
          // 0511 (M9): the refusal this project answers, through `replaces`; absent for every other project.
          ..['previousRefusal'] = a['previous'] is Map ? '${(a['previous'] as Map)['reviewNote'] ?? ''}' : null
          ..['customerName'] = a['customerName'] is String ? a['customerName'] as String : ''
          // The customer's picture (S-C3b, 0432) for the card's own header avatar, which draws the board's stock picture
          // without one: a projects row shows its person once, there, and the name line under the card keeps the tap.
          ..['customerImageUrl'] = a['customerImageUrl'] is String ? (a['customerImageUrl'] as String).trim() : '';
    return withQueuePerson(AskedService.fromJson(doc), a, 'customer');
  }

  /// D21: a publication (`open`), with no note, as the site sends it; or a
  /// refusal with the reason the customer reads — trimmed and cut between
  /// characters within the column's cap. The page sends none without one, as
  /// the site refuses to and the Firebase page did. Refused by name: 404
  /// `not_found` (no longer there to decide), 403 `forbidden` (no longer
  /// stepped up), 409 `conflict` reason `state_changed`.
  ///
  /// [seen] is the status the screen DREW, as the wire says it (`project.status.name`: `pending`, `open` or `rejected`): the server refuses the press with 409 `conflict` reason
  /// `state_changed` when the row is no longer in it (Q3: nothing is saved, nobody is told). Required, with no default: a caller that forgot
  /// it would compile and overwrite a colleague's decision.
  Future<void> decide(String id, {required bool publish, required String seen, String note = ''}) async {
    await _client.postJson(
        '/admin/requests/${Uri.encodeComponent(id)}/decision',
        publish
            ? <String, dynamic>{'status': 'open', 'seenStatus': seen}
            : <String, dynamic>{'status': 'rejected', 'note': cutTextToCodePoints(note.trim(), noteMax), 'seenStatus': seen},
        auth: true);
  }
}
