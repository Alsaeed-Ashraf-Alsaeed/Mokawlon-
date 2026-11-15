// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../models/company_model.dart';
import '../models/rate__model.dart';
import 'api_client.dart';
import 'contractors_reads.dart';
import 'page.dart';
import 'places_api.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// The directory over the API (C1), answering the SAME `QueryPage` of rows
/// `UserModel.fromJson` reads — so `UsersCubit` changes only its call target.
///
/// The cursor lives HERE, per filter shape: the cubit says `reset` and
/// nothing else, and each `workers|…` key walks
/// its own position. The token is the server's `nextCursor`, carried opaquely;
/// `exhausted` is its absence.
class ContractorsApi implements ContractorsReads {
  ContractorsApi(this._client, this._places, this._trades);

  factory ContractorsApi.fromEnvironment() {
    // A token store, or the optional sign-in has no session to read and every read goes as a guest.
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return ContractorsApi(client, PlacesApi.shared(), TradesApi.shared());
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
    int? limit,
    bool? verifiedOnly,
    double? minRating,
  }) async {
    final bool sortByRating = byRating == true;
    final bool verified = verifiedOnly == true;
    // Each filter its own place in the list: a page read under one is never continued under another.
    final String key = 'workers|${sortByRating ? 'rating' : 'date'}|$service|$location'
        '${verified || minRating != null ? '|$verified|$minRating' : ''}';
    final _Position position = _positions.putIfAbsent(key, () => _Position());
    // From the top asks as if the place were new, and the place moves only once the server answers: a read that
    // fails leaves it where it was, under the rows the cubit keeps, so the next page follows those rows instead of
    // adding the first page again below them.
    final bool fromTop = reset == true;
    if (!fromTop && position.exhausted) return QueryPage.end;
    final String? cursor = fromTop ? null : position.cursor;

    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    // The picker's words → the API's ids. An unknown word matches nothing.
    final String wanted = AllCities.placeOrNull(location ?? '') ?? '';
    final int? cityId = wanted.isEmpty ? null : names.cityId(wanted);
    if (wanted.isNotEmpty && cityId == null) { position.end(); return QueryPage.end; }
    final bool region = cityId != null && names.isRegion(cityId);
    final String label = (service ?? '').trim();
    final int? tradeId = label.isEmpty ? null : trades.idOf(label);
    if (label.isNotEmpty && tradeId == null) { position.end(); return QueryPage.end; }

    final Map<String, dynamic> json = await _client.getJson('/contractors', authIfSignedIn: true, query: <String, Object?>{
      if (tradeId != null) 'trade': '$tradeId',
      if (cityId != null) region ? 'region' : 'city': '$cityId',
      // «الحسابات الموثّقة فقط» and a rating floor (C1's `verified`, `minRating`): the server narrows, nothing is
      // filtered here.
      if (verified) 'verified': 'true',
      if (minRating != null) 'minRating': '$minRating',
      'sort': sortByRating ? 'rating' : 'newest',
      if (cursor != null) 'cursor': cursor,
      'limit': '${(limit ?? pageSize).clamp(1, ContractorsReads.maxPageSize)}',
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

  /// C2. A phone address is the legacy path — the API answers 301 to the slug
  /// and the client follows it; 404 (not there, not a contractor, suspended,
  /// a typo — one answer) is null.
  @override
  Future<UserModel?> fetchProfile(String address) async {
    if (address.trim().isEmpty) return null;
    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    try {
      final Map<String, dynamic> json = await _client.getJson('/contractors/${Uri.encodeComponent(address.trim())}');
      final Object? id = json['id'];
      if (id is! String || id.isEmpty) return null;
      return UserModel.fromJson(contractorJsonFromApi(json, names, trades, detail: true));
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  /// C3. A page of 15, newest first; the token is `nextCursor`; a subject the
  /// API does not serve is an empty, exhausted page rather than an error.
  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async {
    if (address.trim().isEmpty) return ReviewsPage.end;
    try {
      final Map<String, dynamic> json = await _client.getJson('/contractors/${Uri.encodeComponent(address.trim())}/reviews', query: <String, Object?>{
        if (startAfter != null) 'cursor': '${startAfter.token}',
        'limit': '$pageSize',
      });
      final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
      final dynamic next = json['nextCursor'];
      final List<RateModel> reviews = <RateModel>[];
      for (final dynamic item in items) {
        if (item is! Map) continue;
        final Map<String, dynamic> r = Map<String, dynamic>.from(item);
        final Object? id = r['id'];
        if (id is! String || id.isEmpty) continue;
        reviews.add(RateModel.fromJson(rateJsonFromApi(r), id: id));
      }
      return ReviewsPage(
        reviews: reviews,
        cursor: next is String && next.isNotEmpty ? PageCursor(next) : null,
        exhausted: next is! String || next.isEmpty,
      );
    } on ApiException catch (e) {
      if (e.status == 404) return ReviewsPage.end;
      rethrow;
    }
  }

  /// C4. A page of 15 past works, newest first; the token is `nextCursor`; a subject the API does
  /// not serve is an empty, exhausted page, as C3's.
  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async {
    if (address.trim().isEmpty) return PortfolioPage.end;
    try {
      final Map<String, dynamic> json = await _client.getJson('/contractors/${Uri.encodeComponent(address.trim())}/photos', query: <String, Object?>{
        if (startAfter != null) 'cursor': '${startAfter.token}',
        'limit': '$pageSize',
      });
      final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
      final dynamic next = json['nextCursor'];
      return PortfolioPage(
        projects: items.whereType<Map>().map(projectJsonFromApi).toList(),
        cursor: next is String && next.isNotEmpty ? PageCursor(next) : null,
        exhausted: next is! String || next.isEmpty,
      );
    } on ApiException catch (e) {
      if (e.status == 404) return PortfolioPage.end;
      rethrow;
    }
  }
}

/// A past work, from C2's `portfolio` or a C4 page → the row `ProjectModel.fromJson` reads:
///   title → name · note → comment · imageUrl as is · completedOn → date · id as is · photos as
///   is (the cover first).
Map<String, dynamic> projectJsonFromApi(Map p) => <String, dynamic>{
      'name': p['title'] ?? '',
      'comment': p['note'] ?? '',
      'imageUrl': p['imageUrl'] ?? '',
      'date': p['completedOn'] ?? '',
      'id': p['id'] ?? '',
      'photos': p['photos'] is List ? p['photos'] : const <String>[],
    };

/// A C3 review → the document shape `RateModel.fromJson` reads. `id` is passed
/// beside it, never derived: a reply addresses the review by it.
///   writtenAt → date (ISO; the tile prints the first ten characters) ·
///   reply/repliedAt → reply/replyDate (null → '') · raterName as is ('' →
///   «عميل») · criteria as is (the four enum names) · !legacy → a sentinel
///   projectDate so «موثّق» shows; the rater's phone and the subject's are
///   NOT on the wire, by design, and stay ''.
Map<String, dynamic> rateJsonFromApi(Map<String, dynamic> r) => <String, dynamic>{
      'rate': r['rate'] ?? 0,
      'body': r['body'] ?? '',
      'date': r['writtenAt'] ?? '',
      'raterName': r['raterName'] ?? '',
      'raterImageUrl': '',
      'rateAdderPhone': '',
      'subjectPhone': '',
      'projectDate': r['legacy'] == true ? '' : 'verified',
      'criteria': r['criteria'] is Map ? Map<String, dynamic>.from(r['criteria'] as Map) : <String, dynamic>{},
      'reply': r['reply'] ?? '',
      'replyDate': r['repliedAt'] ?? '',
    };

class _Position {
  String? cursor;
  bool exhausted = false;

  /// An answer that nothing matches: the list ends where it starts.
  void end() {
    cursor = null;
    exhausted = true;
  }
}

/// A C1 card, or with `detail` a C2 profile, → the document shape
/// `UserModel.fromJson` reads.
///
/// One table, API name → the model's key (the detail rows marked C2):
///   id → apiId, slug → slug (new on the model; the card's address for C2/C3)
///   · cityId/regionId → location (the city's name, else the region's) ·
///   trades[int] → services (labels from the catalogue; an unknown id is no
///   chip) · ratingAvg → commulativeRating (the PROJECT average: the contractor
///   page's «تقييم المشاريع»; null stays absent) · ratingCount → ratingCount ·
///   overall {count, avg} → overall, the card's stars (0456; absent from an older
///   server, so absent here) · responseMinutes → quoteResponses 3 and
///   quoteResponseMinutes 3×m, so `responseLabel` reads the same figure
///   (null → 0/0: no badge) · verified → verificationStatus 'verified'|
///   'unverified' (C1 collapses the enum to the badge) · joinedAt → date ·
///   isAvailable absent → true (the model's default) · wasCustomer false (the
///   directory is contractors only) · phone, jobsDone, projects, hourlyRate,
///   serial, criteriaAvg, nafathVerified: NOT on the card — '' / [] / false.
///   A stray `phone` on a card is NOT trusted: the directory withholds it by
///   design, and a value that arrived anyway is dropped (mirrors
///   contractors.test.ts's "no phone reaches the wire").
///   C2 (detail): phone → phone (published by owner decision AQ) · whatsapp →
///   whatsapp (the proved WhatsApp number, else the phone: the page's واتساب
///   dials it; main2's parity sweep, rule 2) · nafathVerified as is ·
///   hourlyRateText → hourlyRate · trades[{tradeId, ordinal}] → services in
///   ordinal order · portfolio[{title, note, imageUrl, completedOn}] →
///   projects[{name, comment, imageUrl, date}] (the first twelve; C4 pages the
///   rest) · portfolioTotal → portfolioTotal · jobsDoneCount → jobsDoneCount
///   (a COUNT; the list stays empty) · avgResponseMinutes as C1's
///   responseMinutes · criteriaAvg: C2 serves none — {} and the summary
///   averages the page in hand.
///   The response-time figures restate a gate the SERVER already applied:
///   `contractors.ts` publishes the minutes only when `quote_responses >= 3`
///   (its own floor, the same 3 `responseLabel` tests), so `quoteResponses: 3`
///   is "the floor was met", not a count. The threshold lives in both files;
///   a reader changing one must meet the other (c8, 54b).
Map<String, dynamic> contractorJsonFromApi(Map<String, dynamic> a, PlaceNames names, TradeNames trades, {bool detail = false}) {
  final String city = names.cityName(a['cityId']);
  final List<String> services;
  if (a['trades'] is List) {
    final List<dynamic> raw = a['trades'] as List;
    final List<dynamic> ids = raw.every((dynamic t) => t is Map)
        ? (raw.cast<Map>().toList()..sort((Map x, Map y) => ((x['ordinal'] ?? 0) as num).compareTo((y['ordinal'] ?? 0) as num))).map((Map t) => t['tradeId']).toList()
        : raw;
    services = ids.map(trades.label).where((String l) => l.isNotEmpty).toList();
  } else {
    services = <String>[];
  }
  final num? responseMinutes = (detail ? a['avgResponseMinutes'] : a['responseMinutes']) is num
      ? (detail ? a['avgResponseMinutes'] : a['responseMinutes']) as num
      : null;
  final List<Map<String, dynamic>> projects = detail && a['portfolio'] is List
      ? (a['portfolio'] as List).whereType<Map>().map(projectJsonFromApi).toList()
      : <Map<String, dynamic>>[];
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
    if (a['overall'] is Map) 'overall': a['overall'],
    'quoteResponses': responseMinutes == null ? 0 : 3,
    'quoteResponseMinutes': responseMinutes == null ? 0 : responseMinutes * 3,
    'verificationStatus': a['verified'] == true ? 'verified' : 'unverified',
    'isAvailable': a['isAvailable'] is bool ? a['isAvailable'] : true,
    'date': a['joinedAt'] ?? '',
    'wasCustomer': false,
    'phone': detail ? (a['phone'] ?? '') : '',
    'stars': '',
    'serial': '',
    'hourlyRate': detail ? (a['hourlyRateText'] ?? '') : '',
    'projects': projects,
    'jobsDone': <dynamic>[],
    if (detail && a['jobsDoneCount'] is num) 'jobsDoneCount': a['jobsDoneCount'],
    if (detail && a['portfolioTotal'] is num) 'portfolioTotal': a['portfolioTotal'],
    'whatsapp': detail ? (a['whatsapp'] ?? '') : '',
    'assessments': <dynamic>[],
    'comments': <dynamic>[],
    'goods': <dynamic>[],
    'criteriaAvg': <String, dynamic>{},
    'nafathVerified': detail && a['nafathVerified'] == true,
    // The page's "is this already the profile?" (profileNeedsFetch): C2's detail
    // is, and nothing else is (rev22, API-ONLY W-1).
    'publicProfile': detail,
  };
}
