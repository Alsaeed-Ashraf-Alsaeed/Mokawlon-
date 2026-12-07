// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../models/idea_model.dart';
import '../models/json_parsing.dart';
import '../models/project.dart' show albumFrom;
import 'api_client.dart';
import 'ideas_reads.dart';
import 'places_api.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// The gallery over the API (C7, `GET /ideas`), answering the same
/// [IdeaPhoto]s the Firestore twin projected from contractor documents — so
/// `UsersCubit.paginateIdeas` changed only its call target.
///
/// The cursor lives HERE, per filter shape: the token is the server's
/// `nextCursor`, carried opaquely, and `exhausted` is its absence.
class IdeasApi implements IdeasReads {
  IdeasApi(this._client, this._places, this._trades);

  factory IdeasApi.fromEnvironment() {
    // A token store, or the optional sign-in has no session to read and every read goes as a guest.
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return IdeasApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  final Map<String, _Position> _positions = <String, _Position>{};

  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async {
    final _Position position = _positions.putIfAbsent('ideas|$trade|$city', () => _Position());
    // From the top asks as if the place were new, and the place moves only once the server answers: a read that
    // fails leaves it where it was, under the photographs the cubit keeps (`ContractorsApi.paginateAllWorkers`).
    final bool fromTop = reset == true;
    if (!fromTop && position.exhausted) return IdeasPage.end;
    final String? cursor = fromTop ? null : position.cursor;

    final PlaceNames names = await _places.catalogue();
    final TradeNames trades = await _trades.catalogue();
    // The pickers' words → the API's ids. An unknown word matches nothing.
    final String place = AllCities.placeOrNull(city ?? '') ?? '';
    final int? cityId = place.isEmpty ? null : names.cityId(place);
    if (place.isNotEmpty && cityId == null) { position.end(); return IdeasPage.end; }
    // A region's own entry («الرياض» names the province and its seat) is filtered as its region, as the directory
    // filters it (`ContractorsApi`): the whole province's photographs, not only the ones filed under the entry (0546).
    final bool region = cityId != null && names.isRegion(cityId);
    final String label = (trade ?? '').trim();
    final int? tradeId = label.isEmpty ? null : trades.idOf(label);
    if (label.isNotEmpty && tradeId == null) { position.end(); return IdeasPage.end; }

    final Map<String, dynamic> json = await _client.getJson('/ideas', authIfSignedIn: true, query: <String, Object?>{
      if (tradeId != null) 'trade': '$tradeId',
      if (cityId != null) region ? 'region' : 'city': '$cityId',
      if (cursor != null) 'cursor': cursor,
      'limit': '${(limit ?? IdeasReads.pageSize).clamp(1, IdeasReads.maxPageSize)}',
    });
    final List<dynamic> items = json['items'] is List ? json['items'] as List : const <dynamic>[];
    final dynamic next = json['nextCursor'];
    position.cursor = next is String && next.isNotEmpty ? next : null;
    position.exhausted = position.cursor == null;
    final List<IdeaPhoto> photos = <IdeaPhoto>[];
    for (final dynamic item in items) {
      if (item is! Map) continue;
      final IdeaPhoto? photo = ideaPhotoFromApi(Map<String, dynamic>.from(item), names, trades);
      if (photo != null) photos.add(photo);
    }
    return IdeasPage(photos, exhausted: position.exhausted);
  }
}

/// A C7 item → the [IdeaPhoto] the grid draws, or null for one it cannot
/// (no id, or no picture: a tile with nothing in it is worse than one fewer).
///   id → portfolioId · imageUrl, title, note as they are · contractorSlug →
///   contractorSlug (the profile's address, C2) · contractorName,
///   contractorImageUrl as they are · contractorVerified as is · cityId →
///   contractorLocation (the city's name; the photograph's own, else its
///   contractor's) · tradeIds → trades (labels from the catalogue; an unknown
///   id is no chip) · createdAt → date. The contractor's phone is NOT on the
///   wire, by design, and stays '' — a stray one is not trusted.
IdeaPhoto? ideaPhotoFromApi(Map<String, dynamic> a, PlaceNames names, TradeNames trades) {
  final String id = asString(a['id']);
  final String imageUrl = asString(a['imageUrl']);
  if (id.isEmpty || imageUrl.trim().isEmpty) return null;
  final List<dynamic> tradeIds = a['tradeIds'] is List ? a['tradeIds'] as List : const <dynamic>[];
  return IdeaPhoto(
    imageUrl: imageUrl,
    title: asString(a['title']),
    note: asString(a['note']),
    contractorPhone: '',
    contractorName: asString(a['contractorName']),
    contractorImageUrl: asString(a['contractorImageUrl']),
    contractorLocation: names.cityName(a['cityId']),
    contractorVerified: a['contractorVerified'] == true,
    trades: tradeIds.map(trades.label).where((String l) => l.isNotEmpty).toList(),
    date: asString(a['createdAt']),
    contractorSlug: asString(a['contractorSlug']),
    portfolioId: id,
  );
}

class _Position {
  String? cursor;
  bool exhausted = false;

  /// An answer that nothing matches: the list ends where it starts.
  void end() {
    cursor = null;
    exhausted = true;
  }
}

/// C8 (`GET /ideas/:id`): the project's pictures in order, the cover first (PORTFOLIO-GALLERY,
/// 0365) — one read, made when a photograph is opened from a reader that carried none (the ideas
/// grid). A project gone (404) has no album to show; every other failure is the caller's.
Future<List<String>> readIdeaAlbum(String id, {ApiClient? client}) async {
  final ApiClient api = client ?? ApiClient.fromEnvironment(tokens: SecureTokenStore());
  try {
    final Map<String, dynamic> json = await api.getJson('/ideas/${Uri.encodeComponent(id)}', authIfSignedIn: true);
    return albumFrom(json['photos']);
  } on ApiException catch (e) {
    if (e.status == 404) return const <String>[];
    rethrow;
  }
}
