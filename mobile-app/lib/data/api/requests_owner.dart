// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import 'api_client.dart';
import 'page.dart';
import 'photo_uploads.dart';
import 'places_api.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// The customer's OWN projects (H4g-2): «طلباتي» in every state, and one of
/// them whole for the edit form — on the API with each photograph's upload and
/// every field D4 takes. The shape `ListingsOwnerReads` set, over [QueryPage]
/// because the users cubit pages rows and builds the models itself.
abstract class RequestsOwnerReads {
  /// «طلباتي», newest first, narrowed to [filter]. [phone] is not sent: the
  /// API knows the customer from the bearer, and the phone is stamped onto
  /// each row, which is how the cubit tells its own rows apart.
  Future<QueryPage> fetchMine({
    required String phone,
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.all,
  });

  /// One of mine, whole — on the API with the uploads behind both galleries
  /// (`AskedService.siteUploadIds`, `inspirationUploadIds`) and the fields the
  /// form does not show. Null when it is not mine. [id] is the row's address:
  /// the API's uuid.
  Future<AskedService?> fetchMineDetail({required String phone, required String id});
}

/// D9 and D10 over the wire, as the signed-in customer.
class RequestsOwnerApi implements RequestsOwnerReads {
  RequestsOwnerApi(this._client, this._places, this._trades);

  factory RequestsOwnerApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return RequestsOwnerApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  /// One page of D9, newest first (MINE-CURSOR).
  static const int pageLimit = 50;

  /// The cursor D9's last page named, held here because [fetchMine] takes none: `reset` reads the
  /// first page and starts it again, and a call without `reset` reads on from it. Only
  /// UsersCubit's guarded loop reads «طلباتي» through this, one page at a time.
  PageCursor? _next;

  @override
  Future<QueryPage> fetchMine({
    required String phone,
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.all,
  }) async {
    if (reset) _next = null;
    final PageCursor? after = _next;
    if (!reset && after == null) return QueryPage.end;
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    final Map<String, dynamic> json = await readOwnerPage(_client, '/me/requests', pageLimit, after);
    final List<dynamic> raw = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final List<PageRow> rows = <PageRow>[
      for (final Map<dynamic, dynamic> m in raw.whereType<Map>())
        PageRow(
          id: '${m['id']}',
          data: requestJsonFromMine(Map<String, dynamic>.from(m), names, trades, phone: phone),
        ),
    ];
    _next = ownerNextCursor(json);
    // The server's verdict before the tab's post-filter: a page «مغلقة» narrows to nothing still
    // says whether another page exists.
    final QueryPage page = QueryPage(rows, exhausted: _next == null);
    if (filter == AskedServiceFilter.all) return page;
    // The post-filter for المغلقة: fifty rows
    // at most, already in hand, and D9's `status` narrows to one word where
    // «مغلقة» means every word but `open`.
    return page.withRows(
        page.rows.where((PageRow row) => filter.matches(row.data['isOpen'] == true)).toList());
  }

  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    if (id.isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    try {
      final Map<String, dynamic> json =
          await _client.getJson('/me/requests/${Uri.encodeComponent(id)}', auth: true);
      return AskedService.fromJson(requestJsonFromMine(json, names, trades, phone: phone));
    } on ApiException catch (e) {
      if (e.status == 404) {
        // A project its customer REPLACED answers 404 with the address of its replacement (0511, `error.replacedBy`): the old
        // address is deleted for good, so the customer's own old links and notices open the new project instead. One hop:
        // the server names the last live project of a chain. Contractors' links get a plain 404 and fall through to null.
        final Object? to = e.extra['replacedBy'];
        if (to is String && to.isNotEmpty && to != id) return fetchMineDetail(phone: phone, id: to);
        return null;
      }
      rethrow;
    }
  }
}

/// MY_REQUEST (request-routes.ts) → the document shape `AskedService.fromJson`
/// reads, plus the fields that exist only on the API (`apiId`, the uploads, the
/// district and the pin), which `fromJson` reads and `toJson` never writes.
/// One table:
///   id → apiId · details → serviceDetails · postedAt → date · cityId →
///   location (the city's name) · tradeIds → services (the catalogue's labels;
///   an id it does not know is dropped) · status as is, isOpen derived from it
///   · sitePhotos / inspirationPhotos → images / inspirationImages and the
///   uploads beside them · projectTypeKey → projectType · the rest by name ·
///   cancelledAt as is, '' for null · cancelledByModerator and replaceable: only a true is one ·
///   hireChatId (D10's alone) as is, '' for null ·
///   customer* : the bearer's own, withheld by the API — [phone] here, names
///   '' · posterFirstName as served (W8-3: the first name the boards show everyone
///   else, so the page's poster row names the customer, not the trades), '' when
///   absent · views: as served (D10/D9, VIEW-COUNTS, 6 Nov 2026: the board's count), 0 when absent.
Map<String, dynamic> requestJsonFromMine(
  Map<String, dynamic> a,
  PlaceNames names,
  TradeNames trades, {
  required String phone,
}) {
  final List<String> services = <String>[];
  for (final Object? id in (a['tradeIds'] is List ? a['tradeIds'] as List : const <dynamic>[])) {
    final String? label = id is num ? trades.labels[id.toInt()] : null;
    if (label != null && !services.contains(label)) services.add(label);
  }
  // One entry per photograph a save will keep (H4i): a migrated address held
  // twice is shown once — across BOTH galleries, where the server counts one
  // address in each as a repeat too; the site's copy is the one kept.
  final Set<String> seen = <String>{};
  final List<PickedPhoto> site = dropRepeatedAddresses(PickedPhoto.fromView(a['sitePhotos']),
      url: (PickedPhoto p) => p.url, uploadId: (PickedPhoto p) => p.uploadId, seen: seen);
  final List<PickedPhoto> inspiration = dropRepeatedAddresses(PickedPhoto.fromView(a['inspirationPhotos']),
      url: (PickedPhoto p) => p.url, uploadId: (PickedPhoto p) => p.uploadId, seen: seen);
  final String status = a['status'] is String ? a['status'] as String : 'pending';
  return <String, dynamic>{
    'apiId': a['id'] ?? '',
    'customerName': '',
    'customerImageUrl': '',
    'customerPhone': phone,
    // W8-3 (pathwalk, 9 Dec 2026): the poster row of the customer's own project said the trades; a contractor's read of it says this.
    'posterFirstName': a['posterFirstName'] is String ? a['posterFirstName'] : '',
    'serviceDetails': a['details'] ?? '',
    'date': a['postedAt'] ?? '',
    'location': names.cityName(a['cityId']),
    'districtId': a['districtId'],
    'districtName': names.districtName(a['districtId']),
    'lat': a['lat'],
    'lng': a['lng'],
    'isOpen': status == 'open',
    'status': status,
    'completedAt': a['completedAt'] ?? '',
    // «إلغاء المشروع» (0390): null on every project its customer did not cancel.
    'cancelledAt': a['cancelledAt'] ?? '',
    // A-a: D10's chat for the hire, '' when none (or on D9's rows, which carry none).
    'hireChatId': a['hireChatId'] is String ? a['hireChatId'] : '',
    'reviewNote': a['reviewNote'] ?? '',
    // TAKEDOWN READ-ONLY (0384): only a true is one; a list from before it names none.
    'takenDown': a['takenDown'] == true,
    // MOD-CANCEL (MC-APP-PROJECT): D9 and D10 say, on every row once the server carries them, whether a moderator's takedown CANCELLED
    // the project and whether its owner may replace it. Only a true is one; absent (a server before MC-S1) is false, which draws what a
    // row drew before.
    'cancelledByModerator': a['cancelledByModerator'] == true,
    'replaceable': a['replaceable'] == true,
    'reviewedAt': '',
    'applicationsCount': a['applicationsCount'] ?? 0,
    // The offers still waiting for the customer's decision (0513), on D9's and D10's rows only; absent from an older server.
    if (a['pendingOffersCount'] is num) 'pendingOffersCount': a['pendingOffersCount'],
    'views': a['views'] is num ? a['views'] : 0,
    'services': services,
    'budgetMin': a['budgetMin'] ?? 0,
    'budgetMax': a['budgetMax'] ?? 0,
    'images': site.urls,
    'inspirationImages': inspiration.urls,
    'siteUploadIds': site.uploadIds,
    'inspirationUploadIds': inspiration.uploadIds,
    'isUrgent': a['isUrgent'] == true,
    'locationUrl': a['locationUrl'] ?? '',
    'projectType': a['projectTypeKey'] ?? '',
    'contractScope': a['contractScope'] ?? '',
    'specs': a['specs'] is Map ? Map<String, dynamic>.from(a['specs'] as Map) : <String, dynamic>{},
  };
}
