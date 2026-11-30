// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/my_offer.dart';
import '../models/offer_change_model.dart';
import '../models/schedule_round_model.dart';
import '../models/service_application_model.dart';
import 'api_client.dart';
import 'contractor_quotes.dart';
import 'customer_quotes.dart';
import 'offer_edits.dart';
import 'quote_negotiation.dart';
import 'schedule_moves.dart';
import 'page.dart';
import 'places_api.dart';
import 'secure_token_store.dart';

/// A contractor's own quotes against the API (H5-1b-3): D12 reads one and D13 files it, D19 lists
/// them all and D14 takes one back — every call by the project's address and SIGNED: a quote is the
/// caller's, and the API knows the caller from the bearer, never from a phone in a path. Every quote
/// passes through [quoteJsonFromApi], every offer through [offerJsonFromApi] and every draft
/// through [quoteDraftToApi]; the three tables there are the whole contract.
class QuotesApi implements ContractorQuotes, CustomerQuotes, QuoteNegotiation, OfferEdits, ScheduleMoves {
  QuotesApi(this._client, this._places);

  factory QuotesApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return QuotesApi(client, PlacesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;

  static const int pageSize = 15;

  /// Where each question's list of offers continues from — keyed by the chip and the order asked
  /// for, so a walk of «مقبول - جارٍ» never continues one begun for «الكل», nor «الأقدم» one begun for
  /// «الأحدث». No entry is "from the top"; an entry mapped to null is spent (as `RequestsApi` keys
  /// its board).
  final Map<String, String?> _next = <String, String?>{};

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
  Future<QueryPage> fetchMyOffers({
    required String contractorPhone,
    bool reset = false,
    OfferFilter filter = OfferFilter.all,
    OfferSort sort = OfferSort.latest,
  }) async {
    // The chip and the order are the server's questions (D19 `filter` and `sort`, by the same
    // names); «الكل» and «الأحدث», its defaults, are asked by asking nothing.
    final String key = '${filter.wire}|${sort.wire}';
    // From the top asks as if the place were new, and the place moves only once the server answers
    // (`ContractorsApi.paginateAllWorkers`).
    if (!reset && _next.containsKey(key) && _next[key] == null) return QueryPage.end;
    final String? cursor = reset ? null : _next[key];
    final PlaceNames names = await _places.catalogue();
    final Map<String, dynamic> json = await _client.getJson('/me/offers', auth: true, query: <String, Object?>{
      'filter': filter == OfferFilter.all ? null : filter.wire,
      'sort': sort == OfferSort.latest ? null : sort.wire,
      'cursor': cursor,
      'limit': '$pageSize',
    });
    final List<PageRow> rows = <PageRow>[
      for (final Map<dynamic, dynamic> m in (json['items'] is List ? json['items'] as List : const <dynamic>[]).whereType<Map>())
        PageRow(id: '${m['id']}', data: offerJsonFromApi(Map<String, dynamic>.from(m), names, contractorPhone: contractorPhone)),
    ];
    final dynamic next = json['nextCursor'];
    final String? more = next is String && next.isNotEmpty ? next : null;
    _next[key] = more;
    return OffersPage(rows, exhausted: more == null, counts: OfferCounts.fromJson(json['counts']));
  }

  @override
  Future<void> withdrawOffer(MyOffer offer) async {
    // Only an offer the API answered has its project's address to withdraw by.
    if (offer.projectApiId.isEmpty) throw StateError('لم يعد هذا المشروع متاحًا');
    await _client.delete('/requests/${Uri.encodeComponent(offer.projectApiId)}/applications/me', auth: true);
  }

  // ---- The negotiation (QuoteNegotiation): D15 and D17, by either party.

  String _quotePath(AskedService project, ServiceApplication quote) {
    // Only a quote the API answered has an address to negotiate by.
    if (project.apiId.isEmpty || quote.apiId.isEmpty) throw StateError('لم يعد هذا العرض متاحًا');
    return '/requests/${Uri.encodeComponent(project.apiId)}/applications/${Uri.encodeComponent(quote.apiId)}';
  }

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    await _client.postJson('${_quotePath(project, quote)}/rounds',
        roundToApi(round, stages: stages, lineAmounts: lineAmounts, seenRounds: seenRounds), auth: true);
  }

  // ---- The offer's other doors (OfferEdits): «حدد السعر», «تحديث التفاصيل» and the re-split, 0513. The quote is the CALLER'S
  // OWN on the project, so each is addressed by the project alone, as D12 and D13 are.

  @override
  Future<List<OfferChange>> setPrice(AskedService project, OfferPriceDraft draft) async =>
      _changesOf(await _client.postJson('${_path(project)}/price', priceDraftToApi(draft), auth: true));

  @override
  Future<List<OfferChange>> setDetails(AskedService project, OfferDetailsDraft draft) async =>
      _changesOf(await _client.sendJson('PATCH', '${_path(project)}/details', detailsDraftToApi(draft), auth: true));

  @override
  Future<List<OfferChange>> resplit(AskedService project, {List<StageAmount>? stageAmounts, List<num>? lineAmounts}) async =>
      _changesOf(await _client.postJson('${_path(project)}/amounts', amountsToApi(stageAmounts: stageAmounts, lineAmounts: lineAmounts),
          auth: true));

  // ---- The schedule talk (ScheduleMoves): «موعد جديد», 0514 — ONE door, either side's, addressed by the project and the quote (the customer
  // names the quote; the contractor's own is the same address).

  @override
  Future<List<ScheduleRound>> moveSchedule(AskedService project, ServiceApplication quote, ScheduleDraft draft) async {
    final Map<String, dynamic> answer = await _client.postJson('${_quotePath(project, quote)}/schedule', scheduleDraftToApi(draft), auth: true);
    return scheduleRoundsFrom(answer['schedule']);
  }

  /// The offer's whole list of steps after a write: `{ id, changes }`.
  static List<OfferChange> _changesOf(Map<String, dynamic> answer) => offerChangesFrom(answer['changes']);

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
      {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {
    await _client.sendJson('PUT', '${_quotePath(project, quote)}/visit', visitToApi(status, visitAt), auth: true);
  }

  // ---- The customer's side (CustomerQuotes): D11 and D16.

  /// D11's page: at most fifty quotes, the most it gives (D11-PAGE, `QUOTES_PAGE`), so a project
  /// of fifty or fewer is one read, as it was before D11 paged.
  static const int quotesPageSize = 50;

  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    if (project.apiId.isEmpty) return QuotesOnPage.none;
    try {
      // D11 mints its own cursor and refuses another list's (400 `bad_cursor`); one refused under
      // an open list is dropped and the first page read, as the owner lists do, and the section
      // keeps each quote once.
      final Map<String, dynamic> json = await readOwnerPage(
          _client, '/requests/${Uri.encodeComponent(project.apiId)}/applications', quotesPageSize, after);
      final Object? approved = json['approved'];
      return QuotesOnPage(
        <ServiceApplication>[
          for (final Map<dynamic, dynamic> m in (json['items'] is List ? json['items'] as List : const <dynamic>[]).whereType<Map>())
            ServiceApplication.fromJson(quoteRowJsonFromApi(Map<String, dynamic>.from(m))),
        ],
        next: ownerNextCursor(json),
        approved: approved is Map ? ServiceApplication.fromJson(quoteRowJsonFromApi(Map<String, dynamic>.from(approved))) : null,
      );
    } on ApiException catch (e) {
      // Not the caller's project, or no such project: ONE answer on the server (D11), one here.
      if (e.status == 404) return QuotesOnPage.none;
      rethrow;
    }
  }

  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async {
    // Only a quote the API answered has an address to read it by.
    if (project.apiId.isEmpty || quote.apiId.isEmpty) return null;
    try {
      final Map<String, dynamic> json = await _client.getJson(_quotePath(project, quote), auth: true);
      return oneQuoteFromApi(json);
    } on ApiException catch (e) {
      // Not the caller's project, a quote that is not on it, one the policy hides, one that is not there: ONE answer on the server (D18), one here.
      if (e.status == 404) return null;
      rethrow;
    }
  }

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {
    // Only a quote the API answered has an address to decide by; the rivals are the server's.
    if (project.apiId.isEmpty || quote.apiId.isEmpty) throw StateError('لم يعد هذا العرض متاحًا');
    // 0521 (LOW-3 of the review of 0515; the owner's Q11: the customer approves the money): THE HIRE NAMES THE OFFER'S STEPS, the number of rows of `changes` (the readers' own:
    // no void step) in the copy it is handed, as D15's `seenRounds` names the talk. The hire is sent on the copy its checked read (D18) just brought, so this count is the
    // check's, and the customer confirmed the page's copy: it is `hireOfferMoved` that refuses a copy whose `changes` count differs from the one confirmed (a step that landed
    // BEFORE the check: the generic sentence, one read, nothing hired). The server's 409 `offer_moved` is what catches a step landing BETWEEN the check and this call; it says
    // the generic sentence too (the owner, 26 Nov 2026) and the page reads once.
    await _client.postJson(
        '/requests/${Uri.encodeComponent(project.apiId)}/applications/${Uri.encodeComponent(quote.apiId)}/decision',
        <String, dynamic>{'decision': 'approved', 'seenChanges': quote.changes.length}, auth: true);
  }

  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {
    if (project.apiId.isEmpty || quote.apiId.isEmpty) throw StateError('لم يعد هذا العرض متاحًا');
    await _client.postJson(
        '/requests/${Uri.encodeComponent(project.apiId)}/applications/${Uri.encodeComponent(quote.apiId)}/decision',
        const <String, dynamic>{'decision': 'rejected'}, auth: true);
  }
}

/// D18's answer, `{ quote, rounds, changes, schedule }`, as the quote D11 hands for the same row: D11's row carries its negotiation, its steps and its
/// schedule inline, as `thread`, `changes` and `schedule`, and D18 carries the same three beside the row, the thread as `rounds` (`quote-read.db.test.ts`
/// holds the two to one thread). So the one table is [quoteRowJsonFromApi]'s, and the hire's check reads the offer exactly as the list brings it.
/// An answer with no `quote` is no answer: null, and the hire's check says it could not check.
ServiceApplication? oneQuoteFromApi(Map<String, dynamic> json) {
  final Object? quote = json['quote'];
  if (quote is! Map) return null;
  return ServiceApplication.fromJson(quoteRowJsonFromApi(<String, dynamic>{
    ...Map<String, dynamic>.from(quote),
    'thread': json['rounds'],
    'changes': json['changes'],
    'schedule': json['schedule'],
  }));
}

/// A quote row the API answered (D11, and D19 under [offerJsonFromApi]) → the document shape
/// `ServiceApplication.fromJson` reads. One table: the terms and standing as [quoteJsonFromApi] maps
/// them, the contractor's cost lines among them (the quote's parties read them) ·
/// id → apiId · contractor.id → contractorId · contractor.name / .imageUrl as the contractor ·
/// visit.at / visit.status → visitAt / visitStatus, and NOT visit.proposedBy (an account id where
/// the app's field holds a phone) · contractor.overall.avg / .count → contractorRating /
/// contractorRatingCount, contractor.fair → contractorFair (the offers page's stars and its «الأفضل تقييماً»
/// order, 17 Nov 2026; a server that sends none leaves the contractor unrated) · contractorPhone:
/// [contractorPhone], '' unless the caller is the contractor — the API sends no phone (`CustomerQuotes`).
Map<String, dynamic> quoteRowJsonFromApi(Map<String, dynamic> q, {String contractorPhone = ''}) {
  final Map<dynamic, dynamic>? contractor = q['contractor'] is Map ? q['contractor'] as Map : null;
  final Map<dynamic, dynamic>? overall = contractor?['overall'] is Map ? contractor!['overall'] as Map : null;
  final Map<dynamic, dynamic>? visit = q['visit'] is Map ? q['visit'] as Map : null;
  return <String, dynamic>{
    ...quoteJsonFromApi(q, contractorPhone: contractorPhone),
    'apiId': q['id'] ?? '',
    'contractorId': contractor?['id'] ?? '',
    'contractorName': contractor?['name'] ?? '',
    'contractorImageUrl': contractor?['imageUrl'] ?? '',
    'contractorRating': overall?['avg'],
    'contractorRatingCount': overall?['count'] ?? 0,
    'contractorFair': contractor?['fair'],
    'visitAt': visit?['at'] ?? '',
    'visitStatus': visit?['status'] ?? 'none',
    if (visit?['proposedByMe'] is bool) 'visitProposedByMe': visit!['proposedByMe'],
  };
}

/// The API's rounds (`thread`, H5-1d) as `QuoteRound.fromJson` reads them: who moved by their ROLE
/// — the app's `by`, and all the wire says of who (no account id reaches a contractor since the
/// H5-1d fix) — the kind, the numbers, the note, the moment.
List<Map<String, dynamic>> threadFromApi(Object? thread) => <Map<String, dynamic>>[
      for (final Object? r in (thread is List ? thread : const <dynamic>[]))
        if (r is Map)
          <String, dynamic>{
            'by': r['byRole'] ?? '', 'kind': r['kind'] ?? '', 'price': r['price'] ?? 0,
            'durationDays': r['durationDays'] ?? 0, 'note': r['note'] ?? '', 'at': r['at'] ?? '',
          },
    ];

/// A round as D15 takes it. A counter carries its price when it states one; an acceptance carries NO number — it accepts the
/// counter it answers, and a number of its own is refused (0263) — and neither does a refusal. The note rides with any of them.
/// NO `durationDays` on any kind: the door writes no days (the offer's days follow its dates, 0512), and a round that carried
/// them was drawn as «اقترح مدة جديدة» for a change nothing made.
///
/// [stages] (0489, 0512): the contractor's milestones re-split to the round's price, on a counter or an acceptance only, as
/// `stageAmounts` — each milestone's KEY and its new AMOUNT, and nothing else: the door writes the amount by key, so a title, a
/// date or a note could never be overwritten by a re-split from a stale page. [lineAmounts] (0512): the parts' new amounts, by
/// 1-based place, in the order every reader publishes `priceLines` in; the same two kinds only. A refusal sends neither, and
/// no number. [seenRounds] (0512, case 1.2): how many rounds the sending page had read; the door answers `talk_moved` when the
/// talk is not at that number under its locks.
Map<String, dynamic> roundToApi(QuoteRound r, {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) =>
    <String, dynamic>{
      'kind': r.kind.name,
      if (r.kind == RoundKind.counter && r.price > 0) 'price': r.price,
      if (r.note.isNotEmpty) 'note': r.note,
      if (stages != null && r.kind != RoundKind.declined)
        'stageAmounts': <Map<String, dynamic>>[
          for (final ProposedStage s in stages) <String, dynamic>{'stageKey': s.id, 'amount': s.amount},
        ],
      if (lineAmounts != null && r.kind != RoundKind.declined)
        'lineAmounts': <Map<String, dynamic>>[
          for (int i = 0; i < lineAmounts.length; i++) <String, dynamic>{'ordinal': i + 1, 'amount': lineAmounts[i]},
        ],
      if (seenRounds != null) 'seenRounds': seenRounds,
    };

/// «حدد السعر» as `POST …/me/price` takes it (0513): each field the draft carries, in D13's own item shapes. Nothing the offer
/// already has: that is `already_priced`.
Map<String, dynamic> priceDraftToApi(OfferPriceDraft d) => <String, dynamic>{
      if (d.price != null) 'price': d.price,
      if (d.priceMode != null) 'priceMode': d.priceMode!.name,
      if (d.priceLines != null) 'priceLines': <Map<String, dynamic>>[for (final QuotePriceLine l in d.priceLines!) l.toJson()],
      if (d.startsOn != null) 'startsOn': d.startsOn,
      if (d.endsOn != null) 'endsOn': d.endsOn,
      // Where the price STANDS (none sent) the milestones are the offer's OWN and the door writes the stored list with only the end dates
      // new (0513 :280-286: a note is compared only when the key is PRESENT, `e.v ? 'note'`, and the list written is the stored one). A
      // note read from the wire is re-normalised on the way in (`clampRoundNote` trims and collapses), so sending it back could differ
      // from the stored bytes and loop on `stages_changed` (A-F7): it is left out, and the stored note stays. Where the price is owed the
      // list is the sheet's own, notes included.
      if (d.stages != null) 'proposedStages': stagesToApi(d.stages!, notes: d.price != null),
    };

/// «تحديث التفاصيل» as `PATCH …/me/details` takes it (0513, `additionalProperties: false`): only what changed. A body with a
/// start date, an amount or a price is a 400, so none is ever built here.
Map<String, dynamic> detailsDraftToApi(OfferDetailsDraft d) => <String, dynamic>{
      if (d.message != null) 'message': d.message,
      if (d.warranty != null) 'warranty': d.warranty,
      if (d.stageTitles != null)
        'stageTitles': <Map<String, dynamic>>[
          for (final ({String stageKey, String title}) t in d.stageTitles!) <String, dynamic>{'stageKey': t.stageKey, 'title': t.title},
        ],
      if (d.lineLabels != null)
        'lineLabels': <Map<String, dynamic>>[
          for (final ({int ordinal, String label}) l in d.lineLabels!) <String, dynamic>{'ordinal': l.ordinal, 'label': l.label},
        ],
    };

/// The re-split of an agreed offer as `POST …/me/amounts` takes it (0513): the milestones' amounts by key and the parts' by place,
/// and nothing else. The door wants at least one list.
Map<String, dynamic> amountsToApi({List<StageAmount>? stageAmounts, List<num>? lineAmounts}) => <String, dynamic>{
      if (stageAmounts != null)
        'stageAmounts': <Map<String, dynamic>>[
          for (final StageAmount a in stageAmounts) <String, dynamic>{'stageKey': a.stageKey, 'amount': a.amount},
        ],
      if (lineAmounts != null)
        'lineAmounts': <Map<String, dynamic>>[
          for (int i = 0; i < lineAmounts.length; i++) <String, dynamic>{'ordinal': i + 1, 'amount': lineAmounts[i]},
        ],
    };

/// Milestones as D13 and D15 take them (`PROPOSED_STAGES_IN`): each by its `stageKey`. Its end date only when it has one
/// (0501): a milestone sent without `endsOn` keeps the date stored under its key, so a round's re-split, or a stage of an
/// older offer, never clears one.
List<Map<String, dynamic>> stagesToApi(List<ProposedStage> stages, {bool notes = true}) => <Map<String, dynamic>>[
      for (final ProposedStage s in stages)
        <String, dynamic>{
          'stageKey': s.id, 'title': s.title, 'amount': s.amount,
          'durationDays': s.durationDays, if (notes) 'note': s.note,
          if (s.hasEnd) 'endsOn': s.endsOn,
        },
    ];

/// «موعد جديد» as `POST …/schedule` takes it (0514, `additionalProperties: false`): the kind and `seenRounds` always (0..10); a proposal's two
/// days; the milestone dates only when there are some to send (a contractor's proposal, a contractor's acceptance: the fit); the note, trimmed,
/// only when there is one (a proposal's is required, an answer's optional). An answer never carries dates: an acceptance applies the proposal's.
Map<String, dynamic> scheduleDraftToApi(ScheduleDraft d) => <String, dynamic>{
      'kind': d.kind.name,
      if (d.kind == ScheduleKind.proposed && d.startsOn != null) 'startsOn': d.startsOn,
      if (d.kind == ScheduleKind.proposed && d.endsOn != null) 'endsOn': d.endsOn,
      if (d.kind != ScheduleKind.refused && d.stageDates != null && d.stageDates!.isNotEmpty)
        'stageDates': <Map<String, dynamic>>[for (final StageDate s in d.stageDates!) s.toJson()],
      if (d.note.trim().isNotEmpty) 'note': d.note.trim(),
      'seenRounds': d.seenRounds.clamp(0, kMaxScheduleRows),
    };

/// A visit as D17 takes it: the move, and the moment only when it is a proposal — as UTC. The page
/// hands the instant its Riyadh picks name (`pickSiteVisit`), already UTC; a moment with no zone is
/// read as the phone's own. Confirming or declining answers the proposal's moment.
Map<String, dynamic> visitToApi(SiteVisitStatus status, String visitAt) => <String, dynamic>{
      'status': status.name,
      if (status == SiteVisitStatus.proposed) 'visitAt': DateTime.parse(visitAt).toUtc().toIso8601String(),
    };

/// D19's offer → the document shape `ServiceApplication.fromJson` reads, plus the project's address
/// (`projectApiId`, which `UsersCubit.offerFrom` builds the offer by). One table:
///   the quote's terms and standing as [quoteJsonFromApi] maps them — the cost lines among them,
///   the contractor's own · requestId → projectApiId · visit.at / visit.status → visitAt /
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
    // Which of «عروضي»'s chips the server put the offer under, from the project's state too.
    'chip': o['chip'],
    'projectSummary': details is String ? details : '',
    'projectLocation': names.cityName(request?['cityId']),
    'customerName': '',
  };
}

/// D12's quote → the document shape `ServiceApplication.fromJson` reads. One table:
///   message, price, durationDays, validDays, materials, vat, vatRate, the four cost lines, status,
///   negotiation, visitStatus by name, lostToHire (0479: a hire of another quote turned it out), closedByBlock (BL1's `closed_by_block_at`: the customer's block ended it),
///   cancelledByModerator (a moderator's takedown of the project ended it) · filedAt → date · visitAt,
///   `null` → '' · proposedStages,
///   each `stageKey` → id · contractorPhone: the caller's own, which the API does not send —
///   the quote IS the caller's · rounds: none, which D12 does not carry (the negotiation is D18's) · changes: as sent (0513),
///   priceLines[].legacy kept (a line read from the old `cost_*` columns).
Map<String, dynamic> quoteJsonFromApi(Map<String, dynamic> q, {String contractorPhone = ''}) => <String, dynamic>{
      // The quote's own address (D12's `id`; D11 and D19 set it again from theirs): what a round
      // and a visit are filed by (H5-1d).
      'apiId': q['id'] ?? '',
      'contractorPhone': contractorPhone,
      'message': q['message'] ?? '',
      'date': q['filedAt'] ?? '',
      'status': q['status'] ?? 'pending',
      // «لم يُختر» rather than «مرفوض» (D11, D12, D18 and D19 since 076ed50e); a server before them sends none: refused.
      'lostToHire': q['lostToHire'] == true,
      // BL1's `closed_by_block_at`: the customer's block ended this offer (`rejected` too), closed for good; a server before it sends none: an offer no block ended.
      'closedByBlock': q['closedByBlock'] == true,
      // A moderator's takedown of the project ended this offer (`rejected`, or the hired one still `approved`), closed for good; a server before the mark sends none: an offer no moderator ended.
      'cancelledByModerator': q['cancelledByModerator'] == true,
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
      // What the offer was filed at before the talk moved it (0501's `filedPrice`; a server before it sends none): the card
      // strikes it beside the price that stands. Absent, the key is not written. 0501 keeps no days of its own as sent: a
      // talk moves the price alone (the period never), so the days as sent are the offer's own.
      if (q['filedPrice'] != null) 'filedPrice': q['filedPrice'],
      if (q['filedDurationDays'] != null) 'filedDurationDays': q['filedDurationDays']
      else if (q['filedPrice'] != null) 'filedDurationDays': q['durationDays'] ?? 0,
      // The offer sheet's terms (0501): how it is priced, its own lines, when it runs, its warranty.
      'priceMode': q['priceMode'] ?? 'total',
      'startsOn': q['startsOn'],
      'endsOn': q['endsOn'],
      'priceLines': <Map<String, dynamic>>[
        for (final Object? l in (q['priceLines'] is List ? q['priceLines'] as List : const <dynamic>[]))
          if (l is Map)
            <String, dynamic>{'label': l['label'] ?? '', 'amount': l['amount'] ?? 0, if (l['legacy'] == true) 'legacy': true},
      ],
      'warranty': q['warranty'] ?? '',
      'visitAt': q['visitAt'] ?? '',
      'visitStatus': q['visitStatus'] ?? 'none',
      // D12's, relative to the caller (H5-1d); D11 and D19 carry it inside `visit`.
      if (q['visitProposedByMe'] is bool) 'visitProposedByMe': q['visitProposedByMe'],
      // The negotiation inline (D11's and D12's `thread`, H5-1d), in the app's own round shape.
      'rounds': threadFromApi(q['thread']),
      // The offer's other steps (0513's `changes`: «حدد السعر», «تحديث التفاصيل», the re-split): the wire's own shape is the
      // model's, so the maps pass through and `OfferChange.tryParse` reads them (a void step, an unknown kind, a `schedule`
      // next to them: dropped there, never an error). A server before 0513 sends none.
      'changes': q['changes'] is List ? q['changes'] : const <dynamic>[],
      // The schedule talk (0514's `schedule`, on every reader of an offer): the rows as sent; `ScheduleRound.tryParse` reads them and drops
      // what it cannot draw. A server before 0514 sends none.
      'schedule': q['schedule'] is List ? q['schedule'] : const <dynamic>[],
      'proposedStages': <Map<String, dynamic>>[
        for (final Object? s in (q['proposedStages'] is List ? q['proposedStages'] as List : const <dynamic>[]))
          if (s is Map)
            <String, dynamic>{
              'id': s['stageKey'] ?? '', 'title': s['title'] ?? '', 'amount': s['amount'] ?? 0,
              'durationDays': s['durationDays'] ?? 0, 'note': s['note'] ?? '', 'endsOn': s['endsOn'],
            },
      ],
    };

/// A quote as D13 takes it — its TERMS, key for key the API's `QuoteDraft`, and nothing about its
/// standing: no status, no date, no contractor, no visit, no negotiation. The body is
/// `additionalProperties: false`, so a key more is a 400 rather than a key ignored.
///
/// The offer sheet's shape (0501; the owner, 20 Nov 2026): the price and how it is set, its own lines, the period (null and
/// null when there is none, which clears a stored one), the warranty and the milestones with their end dates. Nothing of
/// tax, validity, «شروط السعر» or the four fixed cost lines: the sheet no longer asks them (the owner: «not Vat should be
/// icluded by the app», «pricing constraints toggel now remove it»), and the server writes their defaults. The days follow
/// the period on the server, and are sent only where there is no period, as the length of an older offer.
Map<String, dynamic> quoteDraftToApi(ServiceApplication a) => <String, dynamic>{
      'message': a.message,
      'price': a.price,
      'priceMode': a.priceMode.name,
      'priceLines': <Map<String, dynamic>>[for (final QuotePriceLine l in a.priceLines) l.toJson()],
      'startsOn': a.hasPeriod ? a.startsOn : null,
      'endsOn': a.hasPeriod ? a.endsOn : null,
      if (!a.hasPeriod) 'durationDays': a.durationDays,
      'warranty': a.warranty,
      'proposedStages': stagesToApi(a.proposedStages),
    };
