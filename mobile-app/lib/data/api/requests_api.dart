// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import 'api_client.dart';
import 'page.dart';
import 'places_api.dart';
import 'requests_reads.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// The projects board's public reads against the API (H5-0b): D1, the board, and D2, one project —
/// answering the SAME [QueryPage] rows and [AskedService] the cubit and the widgets already take.
///
/// BOTH ASK AS WHOEVER IS SIGNED IN, and as a guest when nobody is (`authIfSignedIn`): the server
/// gives a project's description to a contractor and the project's own customer only (0305), so the
/// same call answers differently by caller, and a lapsed sign-in must still get the board. Every row
/// passes through [requestJsonFromBoard]; the table there is the whole contract. `exhausted` is the
/// ABSENCE of `nextCursor` — the server's verdict — and the cursor is carried back opaquely.
class RequestsApi implements RequestsReads {
  RequestsApi(this._client, this._places, this._trades);

  factory RequestsApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return RequestsApi(client, PlacesApi(client), TradesApi(client));
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  static const int pageSize = 15;

  /// The API's board is open projects alone (YOUR-STEPS, 27 Sep; `RequestsReads`, divergence 1).
  @override
  bool get holdsClosed => false;

  /// Where each question's board continues from — keyed by the question, because a board read for
  /// one set of trades must not continue a walk begun for another (the Firestore twin keys its
  /// cursor the same way). A key with no entry is "from the top"; a key mapped to null is spent.
  final Map<String, String?> _next = <String, String?>{};

  @override
  Future<QueryPage> fetchBoard({
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.open,
    String? postedAfter,
    List<String> trades = const <String>[],
  }) async {
    // The API's board holds open projects alone (YOUR-STEPS, 27 Sep): «المغلقة» has nothing on it.
    if (filter == AskedServiceFilter.closed) return QueryPage.end;
    final PlaceNames names = await _places.catalogue();
    final TradeNames catalogue = await _trades.catalogue();
    // The labels the catalogue holds, as ids, in the contractor's order. A label it does not hold
    // cannot be asked for; when NONE can, no `trades` is sent and the cubit narrows the page by
    // label as on Firestore — never the board narrowed to nothing, and never a label dropped
    // silently into a WIDER question while others were sent.
    final List<String> ids = <String>[];
    for (final String label in trades) {
      final int? id = catalogue.idOf(label.trim());
      if (id != null && !ids.contains('$id')) ids.add('$id');
    }
    final String key = '${ids.join(',')}|${postedAfter ?? ''}';
    if (reset) _next.remove(key);
    if (_next.containsKey(key) && _next[key] == null) return QueryPage.end;
    final String? cursor = _next[key];

    final Map<String, dynamic> json = await _client.getJson('/requests', authIfSignedIn: true, query: <String, Object?>{
      if (ids.isNotEmpty) 'trades': ids,
      // A bare Riyadh date (PostedSince.cutoff); the API wants a date-time — that day's midnight.
      if (postedAfter != null && postedAfter.isNotEmpty) 'postedAfter': '${postedAfter}T00:00:00+03:00',
      'cursor': cursor,
      'limit': '$pageSize',
    });
    final List<PageRow> rows = <PageRow>[
      for (final Map<dynamic, dynamic> m in (json['items'] is List ? json['items'] as List : const <dynamic>[]).whereType<Map>())
        PageRow(id: '${m['id']}', data: requestJsonFromBoard(Map<String, dynamic>.from(m), names, catalogue)),
    ];
    final dynamic next = json['nextCursor'];
    final String? more = next is String && next.isNotEmpty ? next : null;
    _next[key] = more;
    return QueryPage(rows, exhausted: more == null);
  }

  @override
  Future<AskedService?> fetchOne(String idOrSlug) async {
    if (idOrSlug.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    final TradeNames catalogue = await _trades.catalogue();
    try {
      final Map<String, dynamic> json =
          await _client.getJson('/requests/${Uri.encodeComponent(idOrSlug)}', authIfSignedIn: true);
      return AskedService.fromJson(requestJsonFromBoard(json, names, catalogue));
    } on ApiException catch (e) {
      // Not on the board: closed, completed, withdrawn, or never there — one answer.
      if (e.status == 404) return null;
      rethrow;
    }
  }

  /// D8, by the project's address, signed: the app counts only a signed-in viewer's views
  /// (`UsersCubit.registerAskedServiceView`), so the account is the dedup key and no guest key is
  /// sent. A row with no address — a Firestore row reaching an API build — is not counted.
  @override
  Future<bool> recordView(AskedService project) async {
    if (project.apiId.isEmpty) return false;
    final Map<String, dynamic> json = await _client.postJson(
        '/requests/${Uri.encodeComponent(project.apiId)}/views', const <String, dynamic>{}, auth: true);
    return json['counted'] == true;
  }
}

/// A board card (D1) or a project's page (D2) → the document shape `AskedService.fromJson` reads,
/// plus the public reads' own fields (`apiId`, `detailsWithheld`, `photoCount`, `districtId`),
/// which `fromJson` reads and `toJson` never writes. One table:
///   id → apiId · details → serviceDetails, and `null` → '' with detailsWithheld · publishedAt →
///   date · cityId → location (the city's name) · districtId as is · trades → services (the
///   catalogue's labels, in the customer's order; an id it does not hold is dropped) · status:
///   D2's — `open` on the board, and `closed`, `inProgress` or `completed` when one of a project's
///   parties opens it after it left the board (H5-1b-2); D1 sends none, and its rows are open ·
///   photoCount (D1) as is · sitePhotos / inspirationPhotos
///   (D2) → images / inspirationImages · projectTypeKey → projectType · contractScope, specs,
///   budgets, isUrgent, applicationsCount, views by name · customer*: '' — the API sends none.
Map<String, dynamic> requestJsonFromBoard(Map<String, dynamic> a, PlaceNames names, TradeNames trades) {
  final List<String> services = <String>[];
  for (final Object? id in (a['trades'] is List ? a['trades'] as List : const <dynamic>[])) {
    final String label = trades.label(id);
    if (label.isNotEmpty && !services.contains(label)) services.add(label);
  }
  final Object? details = a['details'];
  final String status = a['status'] is String ? a['status'] as String : 'open';
  return <String, dynamic>{
    'apiId': a['id'] ?? '',
    'customerName': '',
    'customerImageUrl': '',
    'customerPhone': '',
    'serviceDetails': details is String ? details : '',
    // Withheld is `null` on the wire, never an absent key and never '' (0305).
    'detailsWithheld': details == null,
    'date': a['publishedAt'] ?? '',
    'location': names.cityName(a['cityId']),
    'districtId': a['districtId'],
    'isOpen': status == 'open',
    'status': status,
    'applicationsCount': a['applicationsCount'] ?? 0,
    'views': a['views'] ?? 0,
    'services': services,
    'budgetMin': a['budgetMin'] ?? 0,
    'budgetMax': a['budgetMax'] ?? 0,
    'images': a['sitePhotos'] is List ? a['sitePhotos'] : const <String>[],
    'inspirationImages': a['inspirationPhotos'] is List ? a['inspirationPhotos'] : const <String>[],
    'photoCount': a['photoCount'] ?? 0,
    'isUrgent': a['isUrgent'] == true,
    'projectType': a['projectTypeKey'] ?? '',
    'contractScope': a['contractScope'] ?? '',
    'specs': a['specs'] is Map ? Map<String, dynamic>.from(a['specs'] as Map) : <String, dynamic>{},
  };
}
