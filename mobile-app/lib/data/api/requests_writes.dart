// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import 'api_client.dart';
import 'places_api.dart';
import 'secure_token_store.dart';
import 'trades_api.dart';

/// Where a customer's project is WRITTEN (H4g-2): Firestore until the write
/// flip, the API's D3/D4 in an API build — the shape `ListingsWrites` set.
abstract class RequestsWrites {
  /// A new project, born pending. Answers the API's address for it — its uuid,
  /// which the cubit keeps as `AskedService.apiId` — or `''` from Firestore,
  /// whose address is the customer's phone and the project's `date`.
  Future<String> publish(AskedService request);

  /// The customer's own edit. On the API it KEEPS its status (D4 — contractors
  /// have applied, and pulling it off the board would strand them); on
  /// Firestore one awaiting review goes back to pending.
  Future<void> updateContent(AskedService request);

  /// Whether this store tells the applicants of an edit itself (0299 does, on
  /// the API). When it does not, the cubit writes `requestEdited` to each of
  /// them — never both, or every applicant is told twice.
  bool get applicantsAreTold;
}

/// D3 and D4 over the wire, as the signed-in customer.
class RequestsWritesApi implements RequestsWrites {
  RequestsWritesApi(this._client, this._places, this._trades);

  factory RequestsWritesApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return RequestsWritesApi(client, PlacesApi(client), TradesApi(client));
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  @override
  bool get applicantsAreTold => true;

  @override
  Future<String> publish(AskedService request) async {
    final Map<String, dynamic> body =
        requestDraftToApi(request, await _places.catalogue(), await _trades.catalogue());
    final Map<String, dynamic> json = await _client.postJson('/requests', body, auth: true);
    return '${json['id']}';
  }

  @override
  Future<void> updateContent(AskedService request) async {
    // A project read from Firestore has no API address; editing it here would
    // PATCH `/requests/` — a route that does not exist — and read as a server
    // fault. Said as what it is: this build does not know the project.
    if (request.apiId.isEmpty) throw const ApiException(0, 'not_found');
    final Map<String, dynamic> body =
        requestDraftToApi(request, await _places.catalogue(), await _trades.catalogue());
    await _client.sendJson('PATCH', '/requests/${Uri.encodeComponent(request.apiId)}', body, auth: true);
  }
}

/// The draft → the API's `DRAFT_BODY` (request-routes.ts), one table —
///   serviceDetails → details · location (a city's name) → cityId ·
///   districtId, lat, lng → as carried (the form never sets them; an edit
///   sends back what the read answered, so a save cannot wipe them) ·
///   locationUrl → through [AskedService.mapsUrlOrEmpty], as every reader ·
///   projectType / contractScope → the keys, '' → null · budget, isUrgent,
///   specs → as they are · services (trade labels, at most five) → tradeIds
///   from the catalogue · images / inspirationImages → the uploads behind them.
///
/// Refused HERE, before a byte is sent: a trade label the catalogue does not
/// know (`unknown_trade`) and a city name it does not know (`unknown_city`) —
/// the form offers only catalogue values, so either is a catalogue drift, not
/// a typo, and a project filed under no city would be announced to nobody —
/// and a photograph with no upload behind it (`photo_not_uploaded`), in either
/// gallery.
Map<String, dynamic> requestDraftToApi(AskedService r, PlaceNames names, TradeNames trades) {
  final List<String> site = _uploadsBehind(r.images, r.siteUploadIds);
  final List<String> inspiration = _uploadsBehind(r.inspirationImages, r.inspirationUploadIds);
  final List<int> tradeIds = <int>[];
  for (final String label in r.services) {
    final int? id = trades.idOf(label.trim());
    if (id == null) throw const ApiException(0, 'unknown_trade');
    if (!tradeIds.contains(id)) tradeIds.add(id);
  }
  final String city = r.location.trim();
  final int? cityId = city.isEmpty ? null : names.cityId(city);
  if (city.isNotEmpty && cityId == null) throw const ApiException(0, 'unknown_city');
  final String projectType = r.projectType.trim();
  final String scope = r.contractScope.trim();
  return <String, dynamic>{
    'details': r.serviceDetails.trim(),
    'cityId': cityId,
    'districtId': r.districtId,
    'lat': r.lat,
    'lng': r.lng,
    'locationUrl': AskedService.mapsUrlOrEmpty(r.locationUrl),
    'projectTypeKey': projectType.isEmpty ? null : projectType,
    'contractScope': scope.isEmpty ? null : scope,
    'budgetMin': r.budgetMin,
    'budgetMax': r.budgetMax,
    'isUrgent': r.isUrgent,
    'specs': Map<String, dynamic>.from(r.specs),
    'tradeIds': tradeIds,
    'siteUploadIds': site,
    'inspirationUploadIds': inspiration,
  };
}

/// The upload behind each photograph, by position — or `photo_not_uploaded`
/// when one has none: an address alone (a Firestore photo, or one the
/// migration carried over), which the API does not take.
List<String> _uploadsBehind(List<String> urls, List<String?> uploadIds) {
  if (uploadIds.length != urls.length) throw const ApiException(0, 'photo_not_uploaded');
  final List<String> ids = <String>[];
  for (final String? id in uploadIds) {
    if (id == null || id.isEmpty) throw const ApiException(0, 'photo_not_uploaded');
    ids.add(id);
  }
  return ids;
}
