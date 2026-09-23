// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import 'api_client.dart';
import 'contractors_reads.dart';
import 'page.dart';
import 'places_api.dart';
import 'trades_api.dart';

/// The directory over the API (C1), answering the SAME `QueryPage` of rows
/// `UserModel.fromJson` reads — so `UsersCubit` changes only its call target.
///
/// The cursor lives HERE, per filter shape, as it does in `UsersFirestore`:
/// the cubit says `reset` and nothing else, and each `workers|…` key walks
/// its own position. The token is the server's `nextCursor`, carried opaquely;
/// `exhausted` is its absence.
class ContractorsApi implements ContractorsReads {
  ContractorsApi(this._client, this._places, this._trades);

  factory ContractorsApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment();
    return ContractorsApi(client, PlacesApi(client), TradesApi(client));
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  static const int pageSize = 15;

  final Map<String, _Position> _positions = <String, _Position>{};

  @override
  Future<QueryPage> paginateAllWorkers({
    bool? reset,
    String? service,
    String? location,
    bool? byRating,
  }) async {
    final bool sortByRating = byRating == true;
    final String key = 'workers|${sortByRating ? 'rating' : 'date'}|$service|$location';
    final _Position position = _positions.putIfAbsent(key, () => _Position());
    if (reset == true) position.reset();
    if (position.exhausted) return QueryPage.end;

    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    // The picker's words → the API's ids. An unknown word matches nothing.
    final String wanted = AllCities.placeOrNull(location ?? '') ?? '';
    final int? cityId = wanted.isEmpty ? null : names.cityId(wanted);
    if (wanted.isNotEmpty && cityId == null) { position.exhausted = true; return QueryPage.end; }
    final bool region = cityId != null && names.isRegion(cityId);
    final String label = (service ?? '').trim();
    final int? tradeId = label.isEmpty ? null : trades.idOf(label);
    if (label.isNotEmpty && tradeId == null) { position.exhausted = true; return QueryPage.end; }

    final Map<String, dynamic> json = await _client.getJson('/contractors', query: <String, Object?>{
      if (tradeId != null) 'trade': '$tradeId',
      if (cityId != null) region ? 'region' : 'city': '$cityId',
      'sort': sortByRating ? 'rating' : 'newest',
      if (position.cursor != null) 'cursor': position.cursor,
      'limit': '$pageSize',
    });
    final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final dynamic next = json['nextCursor'];
    position.cursor = next is String && next.isNotEmpty ? next : null;
    position.exhausted = position.cursor == null;
    final List<PageRow> rows = <PageRow>[];
    for (final dynamic item in items) {
      if (item is! Map) continue;
      final Map<String, dynamic> card = Map<String, dynamic>.from(item);
      final Object? id = card['id'];
      if (id is! String || id.isEmpty) continue;
      rows.add(PageRow(id: id, data: contractorJsonFromApi(card, names, trades)));
    }
    return QueryPage(rows, exhausted: position.exhausted);
  }
}

class _Position {
  String? cursor;
  bool exhausted = false;
  void reset() {
    cursor = null;
    exhausted = false;
  }
}

/// A C1 card → the document shape `UserModel.fromJson` reads.
///
/// One table, API name → the model's key:
///   id → apiId, slug → slug (new on the model; the card's address for C2/C3)
///   · cityId/regionId → location (the city's name, else the region's) ·
///   trades[int] → services (labels from the catalogue; an unknown id is no
///   chip) · ratingAvg → commulativeRating (null stays absent: «جديد») ·
///   ratingCount → ratingCount · responseMinutes → quoteResponses 3 and
///   quoteResponseMinutes 3×m, so `responseLabel` reads the same figure
///   (null → 0/0: no badge) · verified → verificationStatus 'verified'|
///   'unverified' (C1 collapses the enum to the badge) · joinedAt → date ·
///   isAvailable absent → true (the model's default) · wasCustomer false (the
///   directory is contractors only) · phone, jobsDone, projects, hourlyRate,
///   serial, criteriaAvg, nafathVerified: NOT on the card — '' / [] / false.
///   A stray `phone` on a card is NOT trusted: the directory withholds it by
///   design, and a value that arrived anyway is dropped (mirrors
///   contractors.test.ts's "no phone reaches the wire").
Map<String, dynamic> contractorJsonFromApi(Map<String, dynamic> a, PlaceNames names, TradeNames trades) {
  final String city = names.cityName(a['cityId']);
  final List<String> services = a['trades'] is List
      ? (a['trades'] as List).map(trades.label).where((String l) => l.isNotEmpty).toList()
      : <String>[];
  final num? responseMinutes = a['responseMinutes'] is num ? a['responseMinutes'] as num : null;
  return <String, dynamic>{
    'apiId': a['id'] ?? '',
    'slug': a['slug'] ?? '',
    'name': a['name'] ?? '',
    'imageUrl': a['imageUrl'] ?? '',
    'aboutMe': a['aboutMe'] ?? '',
    'location': city.isNotEmpty ? city : names.regionName(a['regionId']),
    'services': services,
    if (a['ratingAvg'] is num) 'commulativeRating': a['ratingAvg'],
    if (a['ratingCount'] is num) 'ratingCount': a['ratingCount'],
    'quoteResponses': responseMinutes == null ? 0 : 3,
    'quoteResponseMinutes': responseMinutes == null ? 0 : responseMinutes * 3,
    'verificationStatus': a['verified'] == true ? 'verified' : 'unverified',
    'isAvailable': a['isAvailable'] is bool ? a['isAvailable'] : true,
    'date': a['joinedAt'] ?? '',
    'wasCustomer': false,
    'phone': '',
    'stars': '',
    'serial': '',
    'hourlyRate': '',
    'projects': <dynamic>[],
    'jobsDone': <dynamic>[],
    'assessments': <dynamic>[],
    'comments': <dynamic>[],
    'goods': <dynamic>[],
    'criteriaAvg': <String, dynamic>{},
    'nafathVerified': false,
  };
}
