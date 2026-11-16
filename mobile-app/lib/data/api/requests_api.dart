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
/// BOTH ASK AS WHOEVER IS SIGNED IN, and as a guest when nobody is (`authIfSignedIn`): the board
/// leaves out the customers the caller blocked, so the same call answers differently by caller, and
/// D2 reads as the caller too — and a lapsed sign-in must still get the board. A closed, hired or
/// finished project is everyone's page since 0317, and the description everyone's since 0316. Every
/// row
/// passes through [requestJsonFromBoard]; the table there is the whole contract. `exhausted` is the
/// ABSENCE of `nextCursor` — the server's verdict — and the cursor is carried back opaquely.
class RequestsApi implements RequestsReads {
  RequestsApi(this._client, this._places, this._trades);

  factory RequestsApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return RequestsApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  static const int pageSize = 15;

  /// Where each question's board continues from — keyed by the question, because a board read for
  /// one set of trades, or one TAB, must not continue a walk begun for another (the server refuses a
  /// cursor from the other tab with a 400). A key
  /// with no entry is "from the top"; a key mapped to null is spent.
  final Map<String, String?> _next = <String, String?>{};

  @override
  Future<QueryPage> fetchBoard({
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.open,
    String? postedAfter,
    List<String> trades = const <String>[],
  }) async {
    // TWO TABS (0317): «المغلقة» is `status=closed` — every published project no longer open, each
    // row carrying its state — and everything else is the open board, «الكل» included, which the
    // API does not answer as a list of its own.
    final bool closedTab = filter == AskedServiceFilter.closed;
    final PlaceNames names = await _places.catalogue();
    final TradeNames catalogue = await _trades.catalogue();
    // The labels the catalogue holds, as ids, in the contractor's order. A label it does not hold
    // cannot be asked for; when NONE can, no `trades` is sent and the cubit narrows the page by
    // label — never the board narrowed to nothing, and never a label dropped silently into a WIDER
    // question while others were sent.
    final List<String> ids = <String>[];
    for (final String label in trades) {
      final int? id = catalogue.idOf(label.trim());
      if (id != null && !ids.contains('$id')) ids.add('$id');
    }
    final String key = '${closedTab ? 'closed' : 'open'}|${ids.join(',')}|${postedAfter ?? ''}';
    // From the top asks as if the place were new, and the place moves only once the server answers: a read that
    // fails leaves it where it was, under the rows the cubit keeps (`ContractorsApi.paginateAllWorkers`).
    if (!reset && _next.containsKey(key) && _next[key] == null) return QueryPage.end;
    final String? cursor = reset ? null : _next[key];

    final Map<String, dynamic> json = await _client.getJson('/requests', authIfSignedIn: true, query: <String, Object?>{
      if (closedTab) 'status': 'closed',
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
      // Not shown: pending, rejected, withdrawn, or never there — one answer. A closed, hired or
      // finished project is shown, with its state (0317).
      if (e.status == 404) return null;
      rethrow;
    }
  }

  /// D8, by the project's address, signed: the app counts only a signed-in viewer's views
  /// (`UsersCubit.registerAskedServiceView`), so the account is the dedup key and no guest key is
  /// sent. A row with no address is not counted.
  @override
  Future<bool> recordView(AskedService project) async {
    if (project.apiId.isEmpty) return false;
    final Map<String, dynamic> json = await _client.postJson(
        '/requests/${Uri.encodeComponent(project.apiId)}/views', const <String, dynamic>{}, auth: true);
    return json['counted'] == true;
  }
}

/// A board card (D1) or a project's page (D2) → the document shape `AskedService.fromJson` reads,
/// plus the public reads' own fields (`apiId`, `photoCount`, `districtId`), which `fromJson` reads
/// and `toJson` never writes. One table:
///   id → apiId · details → serviceDetails (a `null`, which no server sends since 0316, → '') · publishedAt →
///   date · cityId → location (the city's name) · districtId as is · trades → services (the
///   catalogue's labels, in the customer's order; an id it does not hold is dropped) · status: as
///   the server says it — `open` on D1's open board, and the project's own state on its closed tab
///   and on D2: `open`, `closed`, `inProgress` or `completed` (0317); a row with none, from a server
///   before 0317, is open · photoCount (D1) as is · sitePhotos / inspirationPhotos
///   (D2) → images / inspirationImages · projectTypeKey → projectType · contractScope, specs,
///   budgets, isUrgent, applicationsCount, views by name · posterFirstName (0318) as is, '' when the
///   server sends none · cancelledAt (0390: D2 carries it to the project's parties alone, so a card, a
///   guest, a stranger and a contractor who was not hired read null and an older server sends none) as
///   is when it is a string, '' otherwise · customer*: '' — the first name travels as posterFirstName,
///   never as the customer's name, and the API sends no phone; the detail's posterImageUrl (S-C3) →
///   customerImageUrl, the picture the profile the poster's avatar opens shows ('' on a card, and when none).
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
    'customerImageUrl': a['posterImageUrl'] is String ? a['posterImageUrl'] : '',
    'customerPhone': '',
    'serviceDetails': details is String ? details : '',
    'date': a['publishedAt'] ?? '',
    'location': names.cityName(a['cityId']),
    'districtId': a['districtId'],
    'districtName': names.districtName(a['districtId']),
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
    // The board card's first site photo and «موعد البدء» (15 Nov 2026): strings or nothing. A project's own read
    // carries neither; its sitePhotos are the photos, and its start window is in specs.
    'coverPhoto': a['coverPhoto'] is String ? a['coverPhoto'] : '',
    'startWindow': a['startWindow'] is String ? a['startWindow'] : '',
    'posterFirstName': a['posterFirstName'] is String ? a['posterFirstName'] : '',
    // 0390: when the customer cancelled it, which D2 tells the project's parties and nobody else (a stranger's
    // page says only «مغلق»). A string or nothing: `isCancelled` reads any non-empty text as a time, so a number
    // here would make a project cancelled that nobody cancelled.
    'cancelledAt': a['cancelledAt'] is String ? a['cancelledAt'] : '',
    // The site's pin and maps link (16 Nov 2026: «only after the offer accepted»): D2 tells the contractor with a LIVE
    // hire on the project and nobody else; null — everyone else, a board card, an older server — leaves the page without
    // a location, as before.
    if (a['siteLocation'] is Map) ...<String, dynamic>{
      'lat': (a['siteLocation'] as Map)['lat'],
      'lng': (a['siteLocation'] as Map)['lng'],
      'locationUrl': (a['siteLocation'] as Map)['url'] is String ? (a['siteLocation'] as Map)['url'] : '',
    },
    // D2 to a signed caller (W-8g): true only when the caller blocked the customer; absent — a
    // guest, a board card, an older server — is false.
    'customerBlockedByCaller': a['customerBlockedByCaller'] == true,
    // G2 (0382): D2's customer rating as a customer, as it came — absent on a board card.
    if (a['posterRating'] is Map) 'posterRating': Map<String, dynamic>.from(a['posterRating'] as Map),
    // G2's list (0391): D2's newest three of those ratings and the cursor to the rest, as they came.
    if (a['posterReviews'] is Map) 'posterReviews': Map<String, dynamic>.from(a['posterReviews'] as Map),
    'isUrgent': a['isUrgent'] == true,
    'projectType': a['projectTypeKey'] ?? '',
    'contractScope': a['contractScope'] ?? '',
    'specs': a['specs'] is Map ? Map<String, dynamic>.from(a['specs'] as Map) : <String, dynamic>{},
  };
}
