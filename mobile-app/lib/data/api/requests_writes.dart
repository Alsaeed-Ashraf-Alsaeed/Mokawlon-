// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/company_model.dart';
import 'api_client.dart';
import 'photo_uploads.dart' show createUploadsToApi, editPhotosToApi;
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

  /// Closes an open project or reopens a closed one (D5, H4h-3) — nothing
  /// else: the API refuses any other state as `not_toggleable`.
  Future<void> setOpen(AskedService request, {required bool isOpen});

  /// Takes the project down, for good (D7, H4h-3): the row stays for the
  /// contractors who priced it, and both galleries are let go.
  Future<void> withdraw(AskedService request);

  /// «تم إنجاز المشروع» (D6, H4h-3). [completedAt] is the stamp Firestore
  /// stores; the API keeps its own clock. [title] is the name the finished job
  /// carries on the contractor's record.
  Future<void> complete(AskedService request, {required String completedAt, String? title});

  /// Whether this store tells the people a project's doors concern itself —
  /// the applicants of an edit (0299), of a close or reopen (0264) and of a
  /// withdrawal (0300), and the hire of a completion (0300). When it does not,
  /// the cubit writes those notices from the phone — never both, or everyone
  /// is told twice.
  bool get applicantsAreTold;

  /// Whether [invite] is the invitation itself — the API's (W-8i2), which keeps it, once per
  /// customer, contractor and project, ever, from any device, and writes the contractor's notice
  /// in the server's copy. When it is not (Firestore keeps no invitation), the cubit writes the
  /// notice from the phone, as it always has.
  bool get invitesThemselves;

  /// Invites [contractor] to quote on [request]: true when this call invited them, false when
  /// this customer had invited them to it already. Only where [invitesThemselves]; any refusal is
  /// the store's to raise.
  Future<bool> invite(AskedService request, UserModel contractor);
}

/// D3 and D4 over the wire, as the signed-in customer.
class RequestsWritesApi implements RequestsWrites {
  RequestsWritesApi(this._client, this._places, this._trades);

  factory RequestsWritesApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return RequestsWritesApi(client, PlacesApi.shared(), TradesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;
  final TradesApi _trades;

  @override
  bool get applicantsAreTold => true;

  @override
  bool get invitesThemselves => true;

  /// W-8i2: `POST /requests/:id/invitations {contractorId}`, as the signed-in customer — the
  /// project and the contractor by their accounts, nothing else; the notice's copy is the
  /// server's. `{invited}` says whether this call invited them. A project or a contractor this
  /// build has no address for is said as what it is, as [updateContent] says it.
  @override
  Future<bool> invite(AskedService request, UserModel contractor) async {
    if (request.apiId.isEmpty || contractor.apiId.isEmpty) throw const ApiException(0, 'not_found');
    final Map<String, dynamic> json = await _client.postJson(
        '/requests/${Uri.encodeComponent(request.apiId)}/invitations', <String, dynamic>{'contractorId': contractor.apiId},
        auth: true);
    return json['invited'] == true;
  }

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
        requestDraftToApi(request, await _places.catalogue(), await _trades.catalogue(), edit: true);
    await _client.sendJson('PATCH', '/requests/${Uri.encodeComponent(request.apiId)}', body, auth: true);
  }

  /// D5: `POST /requests/:id/status`, open or closed.
  @override
  Future<void> setOpen(AskedService request, {required bool isOpen}) async {
    await _client.postJson('/requests/${_address(request)}/status',
        <String, dynamic>{'status': isOpen ? 'open' : 'closed'}, auth: true);
  }

  /// D7: `DELETE /requests/:id`, answered 204. `async`, so a project with no
  /// API address is a FAILED future like every other refusal here, not a throw
  /// before the future exists.
  @override
  Future<void> withdraw(AskedService request) async {
    await _client.delete('/requests/${_address(request)}', auth: true);
  }

  /// D6: `POST /requests/:id/complete`. The server credits the job and tells
  /// the hire itself (0256, 0300); [completedAt] is Firestore's alone.
  @override
  Future<void> complete(AskedService request, {required String completedAt, String? title}) async {
    await _client.postJson('/requests/${_address(request)}/complete',
        <String, dynamic>{if (title != null && title.trim().isNotEmpty) 'title': title.trim()}, auth: true);
  }

  /// The project's API address — or `not_found` before a byte is sent, for a
  /// project this build read from Firestore, which has none (as [updateContent]).
  static String _address(AskedService request) {
    if (request.apiId.isEmpty) throw const ApiException(0, 'not_found');
    return Uri.encodeComponent(request.apiId);
  }
}

/// The draft → the API's `DRAFT_BODY` (request-routes.ts), one table —
///   serviceDetails → details · location (a city's name) → cityId ·
///   districtId, lat, lng → as carried (the form never sets them; an edit
///   sends back what the read answered, so a save cannot wipe them) ·
///   locationUrl → through [AskedService.mapsUrlOrEmpty], as every reader ·
///   projectType / contractScope → the keys, '' → null · budget, isUrgent,
///   specs → as they are · services (trade labels, at most five) → tradeIds
///   from the catalogue · images / inspirationImages → on a create the uploads
///   behind them; on an [edit], each gallery as its photographs in order, each
///   as its upload or kept by its address (H4i) — a kept address must be one the
///   project holds in THAT gallery.
///
/// Refused HERE, before a byte is sent: a trade label the catalogue does not
/// know (`unknown_trade`) and a city name it does not know (`unknown_city`) —
/// the form offers only catalogue values, so either is a catalogue drift, not
/// a typo — and on a create a photograph with no upload behind it
/// (`photo_not_uploaded`), in either gallery: a new project holds nothing to keep.
///
/// WHY THE CITY IS REFUSED RATHER THAN SENT AS NULL, as a listing sends it: a
/// project with no city is announced to EVERY matching contractor in the
/// Kingdom — the approval's announcement reads "no place on the project:
/// everyone" (0264, and its test "no place reaches everyone"). So a null here
/// would take a project its customer placed in one city, one the catalogue has
/// drifted from, and announce it kingdom-wide. Do not "simplify" this to null.
/// (An earlier version of this comment said the opposite — "announced to
/// nobody" — and was wrong; rev, H4g B3.)
///
/// Trade labels are TRIMMED before the lookup, and that is load-bearing: the
/// app's own list spells «نقل عفش» with a leading space (`jobs` in data.dart),
/// the catalogue without. A test holds it.
Map<String, dynamic> requestDraftToApi(AskedService r, PlaceNames names, TradeNames trades, {bool edit = false}) {
  final Map<String, dynamic> galleries = edit
      ? <String, dynamic>{
          'sitePhotos': editPhotosToApi(r.images, r.siteUploadIds),
          'inspirationPhotos': editPhotosToApi(r.inspirationImages, r.inspirationUploadIds),
        }
      : <String, dynamic>{
          'siteUploadIds': createUploadsToApi(r.images, r.siteUploadIds),
          'inspirationUploadIds': createUploadsToApi(r.inspirationImages, r.inspirationUploadIds),
        };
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
    ...galleries,
  };
}
