// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/my_offer.dart';
import '../models/service_application_model.dart';
import 'api_client.dart';
import 'contractor_quotes.dart';
import 'customer_quotes.dart';
import 'page.dart';
import 'places_api.dart';
import 'secure_token_store.dart';

/// A contractor's own quotes against the API (H5-1b-3): D12 reads one and D13 files it, D19 lists
/// them all and D14 takes one back — every call by the project's address and SIGNED: a quote is the
/// caller's, and the API knows the caller from the bearer, never from a phone in a path. Every quote
/// passes through [quoteJsonFromApi], every offer through [offerJsonFromApi] and every draft
/// through [quoteDraftToApi]; the three tables there are the whole contract.
class QuotesApi implements ContractorQuotes, CustomerQuotes {
  QuotesApi(this._client, this._places);

  factory QuotesApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return QuotesApi(client, PlacesApi(client));
  }

  final ApiClient _client;
  final PlacesApi _places;

  static const int pageSize = 15;

  /// Where each question's list of offers continues from — keyed by the status asked for, so a
  /// walk of «المقبولة» never continues one begun for «الكل». No entry is "from the top"; an entry
  /// mapped to null is spent (as `RequestsApi` keys its board).
  final Map<String, String?> _next = <String, String?>{};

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

  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async {
    // The filter is the server's question (D19 `status`): «قيد المراجعة» is `pending`,
    // «مقبولة» is `approved`, and «الكل» asks nothing.
    final String? status = switch (filter) {
      OfferFilter.all => null,
      OfferFilter.pending => 'pending',
      OfferFilter.approved => 'approved',
    };
    final String key = status ?? 'all';
    if (reset) _next.remove(key);
    if (_next.containsKey(key) && _next[key] == null) return QueryPage.end;
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/me/offers', auth: true, query: <String, Object?>{
      'status': status,
      'cursor': _next[key],
      'limit': '$pageSize',
    });
    final List<PageRow> rows = <PageRow>[
      for (final Map<dynamic, dynamic> m in (json['items'] is List ? json['items'] as List : const <dynamic>[]).whereType<Map>())
        PageRow(id: '${m['id']}', data: offerJsonFromApi(Map<String, dynamic>.from(m), names, contractorPhone: contractorPhone)),
    ];
    final dynamic next = json['nextCursor'];
    final String? more = next is String && next.isNotEmpty ? next : null;
    _next[key] = more;
    return QueryPage(rows, exhausted: more == null);
  }

  @override
  Future<void> withdrawOffer(MyOffer offer) async {
    // Only an offer the API answered has its project's address to withdraw by.
    if (offer.projectApiId.isEmpty) throw StateError('لم يعد هذا المشروع متاحًا');
    await _client.delete('/requests/${Uri.encodeComponent(offer.projectApiId)}/applications/me', auth: true);
  }

  // ---- The customer's side (CustomerQuotes): D11 and D16.

  /// The decision tells the winner and every other applicant, and opens the winner's thread (0259).
  @override
  bool get tellsTheApplicants => true;

  @override
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project) async {
    if (project.apiId.isEmpty) return <ServiceApplication>[];
    try {
      final Map<String, dynamic> json =
          await _client.getJson('/requests/${Uri.encodeComponent(project.apiId)}/applications', auth: true);
      return <ServiceApplication>[
        for (final Map<dynamic, dynamic> m in (json['items'] is List ? json['items'] as List : const <dynamic>[]).whereType<Map>())
          ServiceApplication.fromJson(quoteRowJsonFromApi(Map<String, dynamic>.from(m))),
      ];
    } on ApiException catch (e) {
      // Not the caller's project, or no such project: ONE answer on the server (D11), one here.
      if (e.status == 404) return <ServiceApplication>[];
      rethrow;
    }
  }

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {
    // Only a quote the API answered has an address to decide by; the rivals are the server's.
    if (project.apiId.isEmpty || quote.apiId.isEmpty) throw StateError('لم يعد هذا العرض متاحًا');
    await _client.postJson(
        '/requests/${Uri.encodeComponent(project.apiId)}/applications/${Uri.encodeComponent(quote.apiId)}/decision',
        const <String, dynamic>{'decision': 'approved'}, auth: true);
  }
}

/// A quote row the API answered (D11, and D19 under [offerJsonFromApi]) → the document shape
/// `ServiceApplication.fromJson` reads. One table: the terms and standing as [quoteJsonFromApi] maps
/// them — the cost lines these routes withhold read as unstated (`CustomerQuotes`, divergence 2) ·
/// id → apiId · contractor.id → contractorId · contractor.name / .imageUrl as the contractor ·
/// visit.at / visit.status → visitAt / visitStatus, and NOT visit.proposedBy (an account id where
/// the app's field holds a phone) · contractorPhone: [contractorPhone], '' unless the caller is the
/// contractor — the API sends no phone (`CustomerQuotes`, divergence 1).
Map<String, dynamic> quoteRowJsonFromApi(Map<String, dynamic> q, {String contractorPhone = ''}) {
  final Map<dynamic, dynamic>? contractor = q['contractor'] is Map ? q['contractor'] as Map : null;
  final Map<dynamic, dynamic>? visit = q['visit'] is Map ? q['visit'] as Map : null;
  return <String, dynamic>{
    ...quoteJsonFromApi(q, contractorPhone: contractorPhone),
    'apiId': q['id'] ?? '',
    'contractorId': contractor?['id'] ?? '',
    'contractorName': contractor?['name'] ?? '',
    'contractorImageUrl': contractor?['imageUrl'] ?? '',
    'visitAt': visit?['at'] ?? '',
    'visitStatus': visit?['status'] ?? 'none',
  };
}

/// D19's offer → the document shape `ServiceApplication.fromJson` reads, plus the project's address
/// (`projectApiId`, which `UsersCubit.offerFrom` builds the offer by). One table:
///   the quote's terms and standing as [quoteJsonFromApi] maps them — the cost lines D19 does not
///   carry read as unstated · requestId → projectApiId · visit.at / visit.status → visitAt /
///   visitStatus, and visit.proposedBy NOT mapped: an account id on the API where the app's field
///   holds a phone, and the visit is D17's, not wired · contractor.name / .imageUrl as the
///   contractor · request.details → projectSummary (null, withheld or a project gone, → '') ·
///   request.cityId → projectLocation (the city's name) · customerName: '' — the API sends no
///   customer.
Map<String, dynamic> offerJsonFromApi(Map<String, dynamic> o, PlaceNames names, {String contractorPhone = ''}) {
  final Map<dynamic, dynamic>? request = o['request'] is Map ? o['request'] as Map : null;
  final Object? details = request?['details'];
  return <String, dynamic>{
    ...quoteRowJsonFromApi(o, contractorPhone: contractorPhone),
    'projectApiId': o['requestId'] ?? '',
    'projectSummary': details is String ? details : '',
    'projectLocation': names.cityName(request?['cityId']),
    'customerName': '',
  };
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
