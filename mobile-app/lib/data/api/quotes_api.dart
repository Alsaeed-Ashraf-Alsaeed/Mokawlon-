// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/service_application_model.dart';
import 'api_client.dart';
import 'contractor_quotes.dart';
import 'secure_token_store.dart';

/// A contractor's own quote against the API (H5-1b-3): D12 reads it and D13 files it, both by the
/// project's address and both SIGNED — a quote is the caller's, and the API knows the caller from
/// the bearer, never from a phone in a path. Every quote passes through [quoteJsonFromApi], and
/// every draft through [quoteDraftToApi]; the two tables there are the whole contract.
class QuotesApi implements ContractorQuotes {
  QuotesApi(this._client);

  factory QuotesApi.fromEnvironment() => QuotesApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  /// The API tells the customer of a new quote in the save's own transaction (0307, 0308).
  @override
  bool get tellsTheCustomer => true;

  /// The insert's trigger keeps the contractor's response time (0040).
  @override
  bool get timesTheResponse => true;

  /// D15 and D17 exist on the server; this build does not call them yet.
  @override
  bool get negotiates => false;

  String _path(AskedService project) => '/requests/${Uri.encodeComponent(project.apiId)}/applications/me';

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    if (project.apiId.isEmpty) return null;
    try {
      final Map<String, dynamic> json = await _client.getJson(_path(project), auth: true);
      return ServiceApplication.fromJson(quoteJsonFromApi(json, contractorPhone: contractorPhone));
    } on ApiException catch (e) {
      // No quote of the caller's, or no such project: ONE answer on the server (D12), one here.
      if (e.status == 404) return null;
      rethrow;
    }
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    // Only a row the API answered has an address to file against.
    if (project.apiId.isEmpty) throw StateError('لم يعد هذا المشروع متاحًا');
    final Map<String, dynamic> json =
        await _client.sendJson('PUT', _path(project), quoteDraftToApi(application), auth: true);
    return json['isNew'] == true;
  }
}

/// D12's quote → the document shape `ServiceApplication.fromJson` reads. One table:
///   message, price, durationDays, validDays, materials, vat, vatRate, the four cost lines, status,
///   negotiation, visitStatus by name · filedAt → date · visitAt, `null` → '' · proposedStages,
///   each `stageKey` → id · contractorPhone: the caller's own, which the API does not send —
///   the quote IS the caller's · rounds: none, which D12 does not carry (the negotiation is D18's).
Map<String, dynamic> quoteJsonFromApi(Map<String, dynamic> q, {String contractorPhone = ''}) => <String, dynamic>{
      'contractorPhone': contractorPhone,
      'message': q['message'] ?? '',
      'date': q['filedAt'] ?? '',
      'status': q['status'] ?? 'pending',
      'price': q['price'] ?? 0,
      'durationDays': q['durationDays'] ?? 0,
      'validDays': q['validDays'] ?? 0,
      'materials': q['materials'] ?? 'unspecified',
      'vat': q['vat'] ?? 'unspecified',
      'vatRate': q['vatRate'] ?? 0,
      'costLabour': q['costLabour'] ?? 0,
      'costMaterials': q['costMaterials'] ?? 0,
      'costEquipment': q['costEquipment'] ?? 0,
      'costOther': q['costOther'] ?? 0,
      'negotiation': q['negotiation'] ?? 'none',
      'visitAt': q['visitAt'] ?? '',
      'visitStatus': q['visitStatus'] ?? 'none',
      'proposedStages': <Map<String, dynamic>>[
        for (final Object? s in (q['proposedStages'] is List ? q['proposedStages'] as List : const <dynamic>[]))
          if (s is Map)
            <String, dynamic>{
              'id': s['stageKey'] ?? '', 'title': s['title'] ?? '', 'amount': s['amount'] ?? 0,
              'durationDays': s['durationDays'] ?? 0, 'note': s['note'] ?? '',
            },
      ],
    };

/// A quote as D13 takes it — its TERMS, key for key the API's `QuoteDraft`, and nothing about its
/// standing: no status, no date, no contractor, no visit, no negotiation. The body is
/// `additionalProperties: false`, so a key more is a 400 rather than a key ignored.
Map<String, dynamic> quoteDraftToApi(ServiceApplication a) => <String, dynamic>{
      'message': a.message,
      'price': a.price,
      'durationDays': a.durationDays,
      'validDays': a.validDays,
      'materials': a.materials.name,
      'vat': a.vat.name,
      'vatRate': a.vatRate,
      'costLabour': a.costLabour,
      'costMaterials': a.costMaterials,
      'costEquipment': a.costEquipment,
      'costOther': a.costOther,
      'proposedStages': <Map<String, dynamic>>[
        for (final ProposedStage s in a.proposedStages)
          <String, dynamic>{
            'stageKey': s.id, 'title': s.title, 'amount': s.amount,
            'durationDays': s.durationDays, 'note': s.note,
          },
      ],
    };
