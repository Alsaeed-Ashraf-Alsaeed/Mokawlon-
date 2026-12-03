// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A contractor's own quote over the API (H5-1b-3): D12 read into the app's own quote, D13 sent as
// the draft's TERMS key for key and nothing about their standing, both signed and by the project's
// address; a refusal left as the server named it.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee01';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

AskedService _project({String apiId = _p1}) =>
    AskedService.fromJson(<String, dynamic>{'apiId': apiId, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': ''});

/// D12's answer, every field the route declares.
const Map<String, dynamic> _mine = <String, dynamic>{
  'id': '01a0c1d2-0000-7000-8000-00000000ef01', 'requestId': _p1, 'message': 'أنفذ العمل خلال شهر',
  'price': 42000, 'durationDays': 30, 'validDays': 400, 'materials': 'included', 'vat': 'excluded', 'vatRate': 15,
  'costLabour': 20000, 'costMaterials': 15000, 'costEquipment': 5000, 'costOther': 2000,
  'status': 'pending', 'negotiation': 'none', 'visitAt': null, 'visitStatus': 'none',
  'filedAt': '2026-09-27T08:00:00.000Z', 'decidedAt': null,
  'proposedStages': <Map<String, dynamic>>[
    <String, dynamic>{'stageKey': 'p1', 'title': 'الأساسات', 'amount': 20000, 'durationDays': 10, 'note': 'حفر وصب قواعد'},
    <String, dynamic>{'stageKey': 'p3', 'title': 'التشطيب', 'amount': 22000, 'durationDays': 20, 'note': ''},
  ],
};

class _Server {
  _Server({this.answer});
  final http.Response Function(http.Request req)? answer;
  final List<http.Request> requests = <http.Request>[];

  QuotesApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        return answer?.call(req) ?? http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
      }),
    );
    return QuotesApi(client, PlacesApi(client));
  }
}

void main() {
  test('D12, SIGNED, by the project\'s address: the quote in the app\'s own shape — filedAt as its date, each milestone\'s stageKey as its id, the caller as its contractor', () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(_mine), 200, headers: _json));
    final ServiceApplication q = (await s.api().fetchMyQuote(_project(), contractorPhone: _me))!;
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['GET', '/api/v1/requests/$_p1/applications/me', 'Bearer acc']);
    expect(<Object>[q.message, q.price, q.durationDays, q.validDays, q.vatRate], <Object>['أنفذ العمل خلال شهر', 42000, 30, 400, 15]);
    expect(<Object>[q.materials, q.vat, q.status], <Object>[QuoteMaterials.included, QuoteVat.excluded, ServiceApplicationStatus.pending]);
    expect(<num>[q.costLabour, q.costMaterials, q.costEquipment, q.costOther], <num>[20000, 15000, 5000, 2000]);
    expect(<String>[q.date, q.contractorPhone], <String>['2026-09-27T08:00:00.000Z', _me]);
    expect(q.proposedStages.map((ProposedStage st) => '${st.id}|${st.title}|${st.amount}|${st.durationDays}|${st.note}'),
        <String>['p1|الأساسات|20000|10|حفر وصب قواعد', 'p3|التشطيب|22000|20|']);
  });

  test('NO QUOTE, or no such project — the server\'s one answer, 404 — is null; and a row with no address asks nothing', () async {
    final _Server s = _Server();
    expect(await s.api().fetchMyQuote(_project(), contractorPhone: _me), isNull);
    expect(await s.api().fetchMyQuote(_project(apiId: ''), contractorPhone: _me), isNull);
    expect(s.requests.length, 1, reason: 'a row the API did not answer has no address to ask by');
  });

  test('D13, SIGNED: the draft\'s TERMS, key for key the API\'s QuoteDraft — nothing about standing, contractor, date, visit or negotiation — and isNew as the server says', () async {
    for (final bool fresh in <bool>[true, false]) {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'id': 'q', 'isNew': fresh, 'status': 'pending'}), 200, headers: _json));
      final ServiceApplication draft = ServiceApplication.fromJson(<String, dynamic>{
        'contractorPhone': _me, 'contractorName': 'مقاول', 'date': '2026-09-27 10:00:00', 'status': 'approved',
        'message': 'أنفذ العمل خلال شهر', 'price': 42000, 'durationDays': 30, 'validDays': 400, 'materials': 'included',
        'vat': 'excluded', 'vatRate': 15, 'costLabour': 20000, 'costMaterials': 15000, 'costEquipment': 5000, 'costOther': 2000,
        'visitAt': '2026-10-01', 'visitStatus': 'proposed', 'negotiation': 'countered', 'projectSummary': 'x', 'customerName': 'y',
        'proposedStages': <Map<String, dynamic>>[<String, dynamic>{'id': 'p1', 'title': 'الأساسات', 'amount': 20000, 'durationDays': 10, 'note': 'حفر'}],
      });
      expect(await s.api().fileQuote(_project(), draft), fresh);
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['PUT', '/api/v1/requests/$_p1/applications/me', 'Bearer acc']);
      final Map<String, dynamic> body = jsonDecode(req.body) as Map<String, dynamic>;
      // Written out, not read from the mapper: the offer sheet's shape (0501; the owner, 20 Nov 2026), every key of it in the
      // route's own list (`additionalProperties: false`), and nothing of tax, validity, «شروط السعر» or the fixed cost lines,
      // which the sheet no longer asks (the stored ones are not sent back).
      expect(body.keys.toSet(), <String>{
        'message', 'price', 'priceMode', 'priceLines', 'startsOn', 'endsOn', 'durationDays', 'warranty', 'proposedStages',
      });
      expect(<Object?>[body['priceMode'], body['priceLines'], body['startsOn'], body['endsOn'], body['durationDays'], body['warranty']],
          <Object?>['total', <dynamic>[], null, null, 30, ''], reason: 'no period: the days are the offer\'s own');
      expect(body['proposedStages'], <Map<String, dynamic>>[
        <String, dynamic>{'stageKey': 'p1', 'title': 'الأساسات', 'amount': 20000, 'durationDays': 10, 'note': 'حفر'},
      ], reason: 'a milestone with no end date sends none: it keeps the one stored under its key');
    }
  });

  test('A REFUSAL is the server\'s, left as it named it; and a row with no address is refused before anything is sent', () async {
    final _Server s = _Server(answer: (_) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'not_open'}}), 409, headers: _json));
    final ServiceApplication draft = ServiceApplication.fromJson(<String, dynamic>{'message': 'عرض'});
    await expectLater(s.api().fileQuote(_project(), draft),
        throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'not_open')));
    await expectLater(s.api().fileQuote(_project(apiId: ''), draft), throwsA(isA<StateError>()));
    expect(s.requests.length, 1);
  });

  // ---- «عروضي» (D19) and taking a quote back (D14).
  Map<String, dynamic> offer(String id, {Object? details = 'ترميم مطبخ كامل', String status = 'pending', bool gone = false}) => <String, dynamic>{
        'id': 'q-$id', 'requestId': id,
        'contractor': <String, dynamic>{'id': 'c', 'name': 'مقاول', 'slug': 's', 'imageUrl': 'https://x/c.webp', 'ratingScore': null, 'ratingCount': 0},
        'message': 'عرض', 'price': 42000, 'durationDays': 30, 'validDays': 14, 'materials': 'included', 'vat': 'excluded', 'vatRate': 15,
        // ADVERSARIAL: the API no longer sends `visit.proposedBy` (H5-1d). Kept, so the assertion
        // that the client never reads it into the phone field can fail.
        'status': status, 'negotiation': 'none', 'rounds': 0, 'visit': <String, dynamic>{'at': null, 'status': 'none', 'proposedBy': 'acct-c'},
        'filedAt': '2026-09-27T08:00:00.000Z', 'decidedAt': null, 'proposedStages': <dynamic>[],
        'request': gone ? null : <String, dynamic>{'id': id, 'slug': 'x', 'details': details, 'status': 'open', 'cityId': 7},
      };
  const String p2 = '01a0c1d2-0000-7000-8000-00000000ee09';

  test('D19, SIGNED: each offer carries its project\'s address, the project\'s description as its summary and its city by name — no customer, and no visit proposer (an account id where the app holds a phone)', () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{
          'items': <dynamic>[offer(_p1), offer(p2, gone: true)], 'nextCursor': null}), 200, headers: _json));
    final QueryPage page = await s.api().fetchMyOffers(contractorPhone: _me, reset: true);
    final http.Request req = s.requests.lastWhere((http.Request r) => r.url.path.endsWith('/me/offers'));
    expect(<Object?>[req.headers['authorization'], req.url.queryParameters['limit'], req.url.queryParameters.containsKey('status')], <Object?>['Bearer acc', '15', false]);
    expect(page.exhausted, isTrue);
    final List<PageRow> rows = page.wellFormed.toList();
    final Map<String, dynamic> a = rows[0].data, b = rows[1].data;
    expect(<Object?>[a['projectApiId'], a['projectSummary'], a['projectLocation'], a['contractorName'], a['customerName'], a['date'], a['status']],
        <Object?>[_p1, 'ترميم مطبخ كامل', 'الرياض', 'مقاول', '', '2026-09-27T08:00:00.000Z', 'pending']);
    expect(a.containsKey('visitProposedBy'), isFalse, reason: 'an account id would land in a field the app reads as a phone');
    expect(<Object?>[b['projectApiId'], b['projectSummary'], b['projectLocation']], <Object?>[p2, '', ''], reason: 'a project gone: its address still, no summary, no city');
  });

  test('D19\'s chip and order are the server\'s questions — «نشط» asks `filter=open`, «الأقل سعرًا» `sort=priceLow`, «الكل» and «الأحدث» nothing — and each pair walks its own cursor', () async {
    int calls = 0;
    final _Server s = _Server(answer: (http.Request req) {
      calls++;
      return http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[offer(_p1)], 'nextCursor': 'c$calls', 'counts': null}), 200, headers: _json);
    });
    final QuotesApi api = s.api();
    List<http.Request> offersCalls() => s.requests.where((http.Request r) => r.url.path.endsWith('/me/offers')).toList();
    String asked(http.Request r) =>
        '${r.url.queryParameters['filter']}|${r.url.queryParameters['sort']}|${r.url.queryParameters['cursor']}|${r.url.queryParameters.containsKey('status')}';
    await api.fetchMyOffers(contractorPhone: _me, reset: true, filter: OfferFilter.open);
    await api.fetchMyOffers(contractorPhone: _me, filter: OfferFilter.open);
    // NOT reset: «مقبول - جارٍ» asked mid-walk of «نشط» starts from its own top — a reset here
    // would hide one cursor shared by every question (the first mutation round showed it).
    await api.fetchMyOffers(contractorPhone: _me, filter: OfferFilter.accepted);
    // And an order is a question of its own: «نشط» cheapest first does not continue «نشط» newest first.
    await api.fetchMyOffers(contractorPhone: _me, filter: OfferFilter.open, sort: OfferSort.priceLow);
    await api.fetchMyOffers(contractorPhone: _me, reset: true);
    expect(offersCalls().map(asked), <String>[
      'open|null|null|false', 'open|null|c1|false', 'accepted|null|null|false', 'open|priceLow|null|false', 'null|null|null|false',
    ], reason: 'a walk of one chip or order continued another\'s');
    for (final OfferFilter f in OfferFilter.values.where((OfferFilter f) => f != OfferFilter.all)) {
      await api.fetchMyOffers(contractorPhone: _me, reset: true, filter: f);
      expect(offersCalls().last.url.queryParameters['filter'], f.wire);
    }
    for (final OfferSort o in OfferSort.values.where((OfferSort o) => o != OfferSort.latest)) {
      await api.fetchMyOffers(contractorPhone: _me, reset: true, sort: o);
      expect(offersCalls().last.url.queryParameters['sort'], o.wire);
    }
  });

  test('D19\'S FIRST PAGE CARRIES EVERY CHIP\'S COUNT, and each offer the chip the server put it under', () async {
    const String p3 = '01a0c1d2-0000-7000-8000-00000000ee0a';
    const String p4 = '01a0c1d2-0000-7000-8000-00000000ee0b';
    const String p5 = '01a0c1d2-0000-7000-8000-00000000ee0c';
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{
          'items': <dynamic>[
            <String, dynamic>{...offer(_p1), 'chip': 'closed'}, offer(p2),
            <String, dynamic>{...offer(p3, status: 'approved'), 'chip': 'cancelled'},
            // An older server's two-in-one, never an offer's own chip: read by the offer's status.
            <String, dynamic>{...offer(p4, status: 'approved'), 'chip': 'active'},
            // «الكل» holds every offer and is nobody's own: read by the status too.
            <String, dynamic>{...offer(p5, status: 'rejected'), 'chip': 'all'},
          ],
          'nextCursor': null,
          'counts': <String, dynamic>{'all': 14, 'active': 2, 'open': 1, 'accepted': 1, 'done': 1, 'notPicked': 3,
                                      'notAccepted': 2, 'withdrawn': 1, 'cancelled': 1, 'closed': 4}}),
        200, headers: _json));
    final QueryPage page = await s.api().fetchMyOffers(contractorPhone: _me, reset: true);
    expect(page, isA<OffersPage>());
    final OfferCounts? counts = (page as OffersPage).counts;
    expect(OfferFilter.values.map((OfferFilter f) => counts?.of(f)), <int?>[14, 1, 1, 1, 3, 2, 1, 1, 4]);
    final List<PageRow> rows = page.wellFormed.toList();
    expect(rows.map((PageRow r) => r.data['chip']).toList(), <Object?>['closed', null, 'cancelled', 'active', 'all']);
    final MyOffer? shut = UsersCubit.offerFrom(rows[0]);
    expect(<Object?>[shut?.chip, shut?.standing.cardLabel], <Object?>[OfferFilter.closed, 'مغلق'],
        reason: 'a waiting offer on a closed project reads as closed, not as active');
    final MyOffer? called = UsersCubit.offerFrom(rows[2]);
    expect(<Object?>[called?.chip, called?.standing.cardLabel], <Object?>[OfferFilter.cancelled, 'ملغي'],
        reason: 'an accepted offer on a cancelled project reads as cancelled, not as accepted');
    final MyOffer? twoInOne = UsersCubit.offerFrom(rows[3]);
    expect(<Object?>[twoInOne?.chip, twoInOne?.standing], <Object?>[null, OfferFilter.accepted]);
    final MyOffer? everyones = UsersCubit.offerFrom(rows[4]);
    expect(<Object?>[everyones?.chip, everyones?.standing], <Object?>[null, OfferFilter.notAccepted]);
  });

  test('A READ FROM THE TOP THAT FAILS leaves the place where it was: the next page of the offers follows the ones already read', () async {
    int served = 0;
    bool down = false;
    final _Server s = _Server(answer: (http.Request req) {
      if (down) return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json);
      served++;
      return http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[offer(_p1)], 'nextCursor': 'c$served'}), 200, headers: _json);
    });
    final QuotesApi api = s.api();
    List<http.Request> offersCalls() => s.requests.where((http.Request r) => r.url.path.endsWith('/me/offers')).toList();
    await api.fetchMyOffers(contractorPhone: _me, reset: true);
    await api.fetchMyOffers(contractorPhone: _me);
    down = true;
    await expectLater(api.fetchMyOffers(contractorPhone: _me, reset: true), throwsA(isA<ApiException>()));
    down = false;
    await api.fetchMyOffers(contractorPhone: _me);
    expect(offersCalls().map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'c1', null, 'c2']);
  });

  test('D14, SIGNED, by the project\'s address: 204 is done; a refusal is the server\'s, by name; an offer with no address sends nothing', () async {
    final MyOffer apiOffer = MyOffer(application: ServiceApplication.fromJson(<String, dynamic>{'status': 'pending'}),
        customerPhone: '', serviceDate: '', projectApiId: _p1);
    final _Server ok = _Server(answer: (_) => http.Response('', 204));
    await ok.api().withdrawOffer(apiOffer);
    expect(<Object?>[ok.requests.single.method, ok.requests.single.url.path, ok.requests.single.headers['authorization']],
        <Object?>['DELETE', '/api/v1/requests/$_p1/applications/me', 'Bearer acc']);
    final _Server busy = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'withdraw_limit'}}), 429, headers: _json));
    await expectLater(busy.api().withdrawOffer(apiOffer), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'withdraw_limit')));
    final _Server none = _Server();
    await expectLater(none.api().withdrawOffer(MyOffer(application: apiOffer.application, customerPhone: '+966552160053', serviceDate: 'd')),
        throwsA(isA<StateError>()));
    expect(none.requests, isEmpty);
  });

  // ---- The customer's side (CustomerQuotes): D11 and D16.
  Map<String, dynamic> row(String id, {String status = 'pending', Map<String, dynamic>? visit, List<num> costs = const <num>[0, 0, 0, 0]}) => <String, dynamic>{
        'id': id, 'requestId': _p1,
        'contractor': <String, dynamic>{'id': 'c-$id', 'name': 'مقاول $id', 'slug': 's-$id', 'imageUrl': 'https://x/$id.webp', 'ratingScore': 4.5, 'ratingCount': 3},
        'message': 'عرض $id', 'price': 42000, 'durationDays': 30, 'validDays': 14, 'materials': 'included', 'vat': 'excluded', 'vatRate': 15,
        'status': status, 'negotiation': 'none', 'rounds': 0,
        'visit': visit ?? <String, dynamic>{'at': null, 'status': 'none'},
        'filedAt': '2026-09-27T08:00:00.000Z', 'decidedAt': null,
        'proposedStages': <Map<String, dynamic>>[<String, dynamic>{'stageKey': 'p1', 'title': 'الأساسات', 'amount': 20000, 'durationDays': 10, 'note': ''}],
        'costLabour': costs[0], 'costMaterials': costs[1], 'costEquipment': costs[2], 'costOther': costs[3],
      };
  const String q1 = '01a0c1d2-0000-7000-8000-00000000ef11', q2 = '01a0c1d2-0000-7000-8000-00000000ef12';

  test('D11, SIGNED, by the project\'s address: every quote in the app\'s own shape — its own address, its contractor by account, the visit, the contractor\'s cost lines — with NO PHONE and no visit proposer', () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[
          row(q1, costs: const <num>[12000, 9000, 3000, 1500]),
          // ADVERSARIAL: `proposedBy` is no longer on the wire (H5-1d); this row proves the client
          // would not read an account id into the field it holds a phone in.
          row(q2, status: 'withdrawn', visit: <String, dynamic>{'at': '2026-10-01T09:00:00.000Z', 'status': 'proposed', 'proposedBy': 'c-$q2'}),
        ]}), 200, headers: _json));
    final QuotesOnPage page = await s.api().fetchQuotesOn(_project());
    final List<ServiceApplication> quotes = page.items;
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['GET', '/api/v1/requests/$_p1/applications', 'Bearer acc']);
    // D11's own page, the most it gives, from the top: a project of fifty or fewer is one read (D11-PAGE).
    expect(req.url.queryParameters, <String, String>{'limit': '50'});
    expect(<Object?>[page.next, page.approved], <Object?>[null, null], reason: 'an answer naming no cursor is the last page, and none hired');
    expect(quotes.map((ServiceApplication q) => '${q.apiId}|${q.contractorId}|${q.contractorName}|${q.contractorImageUrl}|${q.status.name}'), <String>[
      '$q1|c-$q1|مقاول $q1|https://x/$q1.webp|pending',
      '$q2|c-$q2|مقاول $q2|https://x/$q2.webp|withdrawn',
    ]);
    final ServiceApplication a = quotes[0], b = quotes[1];
    expect(<Object>[a.message, a.price, a.durationDays, a.validDays, a.date], <Object>['عرض $q1', 42000, 30, 14, '2026-09-27T08:00:00.000Z']);
    expect(a.proposedStages.map((ProposedStage st) => '${st.id}|${st.title}|${st.amount}'), <String>['p1|الأساسات|20000']);
    expect(quotes.map((ServiceApplication q) => q.contractorPhone), <String>['', ''], reason: 'the API sends a customer no contractor\'s phone (CustomerQuotes, divergence 1)');
    // The breakdown reaches the project's customer (the owner, 29 September 2026), and a quote
    // that split nothing reads as zeros — the card then draws no breakdown (`hasBreakdown`).
    expect(<num>[a.costLabour, a.costMaterials, a.costEquipment, a.costOther], <num>[12000, 9000, 3000, 1500]);
    expect(<num>[b.costLabour, b.costMaterials, b.costEquipment, b.costOther], <num>[0, 0, 0, 0]);
    expect(<bool>[a.hasBreakdown, b.hasBreakdown], <bool>[true, false]);
    expect(<Object>[b.visitAt, b.visitStatus, b.visitProposedBy], <Object>['2026-10-01T09:00:00.000Z', SiteVisitStatus.proposed, ''],
        reason: 'an account id would land in a field the app reads as a phone');
  });

  test('THE CONTRACTOR\'S STARS AND «الأفضل تقييماً»\'s ORDER arrive with each quote (the offers page, design C, 17 Nov 2026): the overall, its count and the fair score; a contractor with no rating, and a server that sends neither, read as unrated — never as the project-only `ratingScore` the row also carries', () async {
    Map<String, dynamic> starred(String id, Map<String, dynamic> overall, Object? fair) {
      final Map<String, dynamic> r = row(id);
      r['contractor'] = <String, dynamic>{...r['contractor'] as Map<String, dynamic>, 'overall': overall, 'fair': fair};
      return r;
    }
    const String q3 = '01a0c1d2-0000-7000-8000-00000000ef13';
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[
          starred(q1, <String, dynamic>{'count': 20, 'avg': 4.9}, 4.72),
          starred(q2, <String, dynamic>{'count': 0, 'avg': null}, null),
          // An older server: neither key, only the row's `ratingScore` 4.5 of 3.
          row(q3),
        ]}), 200, headers: _json));
    final List<ServiceApplication> quotes = (await s.api().fetchQuotesOn(_project())).items;
    expect(quotes.map((ServiceApplication q) => '${q.contractorRating}|${q.contractorRatingCount}|${q.contractorFair}|${q.contractorRated}'),
        <String>['4.9|20|4.72|true', 'null|0|null|false', 'null|0|null|false']);
  });

  test('NOT THE CALLER\'S PROJECT, or none — D11\'s one answer, 404 — is no quotes; a row with no address asks nothing; any other failure is raised', () async {
    final _Server none = _Server();
    for (final QuotesOnPage page in <QuotesOnPage>[await none.api().fetchQuotesOn(_project()), await none.api().fetchQuotesOn(_project(apiId: ''))]) {
      expect(<Object?>[page.items, page.next, page.approved], <Object?>[isEmpty, null, null], reason: 'no quotes, and no page after');
    }
    expect(none.requests.length, 1, reason: 'a row the API did not answer has no address to ask by');
    final _Server down = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json));
    await expectLater(down.api().fetchQuotesOn(_project()), throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 503)),
        reason: 'a failure read as «لا توجد عروض بعد» tells the customer nobody applied');
  });

  test('D11-PAGE: a page names where the list goes on, and the next is asked FROM THERE, verbatim; the project\'s hire on every page, wherever it sits, in the shape of a listed quote', () async {
    const String q3 = '01a0c1d2-0000-7000-8000-00000000ef13';
    final _Server s = _Server(answer: (http.Request req) {
      final String? cursor = req.url.queryParameters['cursor'];
      return http.Response(jsonEncode(<String, dynamic>{
        'items': cursor == null ? <dynamic>[row(q1), row(q2)] : <dynamic>[row(q3, status: 'approved')],
        'nextCursor': cursor == null ? 'RDExOnBhZ2Ux+/=' : null,
        'approved': row(q3, status: 'approved'),
      }), 200, headers: _json);
    });
    final QuotesApi api = s.api();
    final QuotesOnPage one = await api.fetchQuotesOn(_project());
    expect(one.items.map((ServiceApplication q) => q.apiId), <String>[q1, q2]);
    expect(one.next?.token, 'RDExOnBhZ2Ux+/=');
    expect(<Object?>[one.approved?.apiId, one.approved?.isApproved, one.approved?.contractorId, one.approved?.price], <Object?>[q3, true, 'c-$q3', 42000],
        reason: 'the hire past page one, read as D11 lists a quote');
    final QuotesOnPage two = await api.fetchQuotesOn(_project(), after: one.next);
    expect(s.requests.last.url.queryParameters, <String, String>{'limit': '50', 'cursor': 'RDExOnBhZ2Ux+/='},
        reason: 'the cursor goes back as it came, never rebuilt');
    expect(<Object?>[two.items.single.apiId, two.next], <Object?>[q3, null]);
  });

  test('D11-PAGE: a cursor D11 refuses (400 bad_cursor) is dropped and the FIRST page read, as the owner lists do; any other refusal of a later page is raised', () async {
    final List<String?> asked = <String?>[];
    final _Server s = _Server(answer: (http.Request req) {
      final String? cursor = req.url.queryParameters['cursor'];
      asked.add(cursor);
      if (cursor == 'stale') {
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'bad_cursor'}}), 400, headers: _json);
      }
      if (cursor == 'down') {
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json);
      }
      return http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[row(q1)], 'nextCursor': 'next', 'approved': null}), 200, headers: _json);
    });
    final QuotesOnPage page = await s.api().fetchQuotesOn(_project(), after: const PageCursor('stale'));
    expect(asked, <String?>['stale', null]);
    expect(<Object?>[page.items.single.apiId, page.next?.token, page.approved], <Object?>[q1, 'next', null]);
    await expectLater(s.api().fetchQuotesOn(_project(), after: const PageCursor('down')),
        throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 503)));
  });

  ServiceApplication quote(String apiId, {String phone = ''}) =>
      ServiceApplication.fromJson(<String, dynamic>{'apiId': apiId, 'contractorPhone': phone, 'status': 'pending'});

  test('D16, SIGNED, by the project\'s and the quote\'s addresses: the body is exactly {decision: approved, seenChanges: <the steps the copy read>} — the rivals are the server\'s to decide, never sent', () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'status': 'approved'}), 200, headers: _json));
    await s.api().approve(_project(), quote(q1), losers: <ServiceApplication>[quote(q2)]);
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']],
        <Object?>['POST', '/api/v1/requests/$_p1/applications/$q1/decision', 'Bearer acc']);
    // 0521 (LOW-3): the copy of the offer this hire is made from read no steps (`changes` is empty), and the body says so: zero.
    expect(jsonDecode(req.body), <String, dynamic>{'decision': 'approved', 'seenChanges': 0});
  });

  test('«رفض»: D16, SIGNED, by the same addresses, the body exactly {decision: rejected}; no address, nothing sent', () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'status': 'rejected'}), 200, headers: _json));
    await s.api().reject(_project(), quote(q2));
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']],
        <Object?>['POST', '/api/v1/requests/$_p1/applications/$q2/decision', 'Bearer acc']);
    expect(jsonDecode(req.body), <String, dynamic>{'decision': 'rejected'});
    await expectLater(s.api().reject(_project(), quote('', phone: _me)), throwsA(isA<StateError>()));
    await expectLater(s.api().reject(_project(apiId: ''), quote(q1)), throwsA(isA<StateError>()));
    expect(s.requests.length, 1);
  });

  test('A DECISION REFUSED is the server\'s, left as it named it; a quote or a project with no address is refused before anything is sent', () async {
    final _Server s = _Server(answer: (_) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'already_hired'}}), 409, headers: _json));
    await expectLater(s.api().approve(_project(), quote(q1), losers: const <ServiceApplication>[]),
        throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'already_hired')));
    await expectLater(s.api().approve(_project(), quote('', phone: _me), losers: const <ServiceApplication>[]), throwsA(isA<StateError>()));
    await expectLater(s.api().approve(_project(apiId: ''), quote(q1), losers: const <ServiceApplication>[]), throwsA(isA<StateError>()));
    expect(s.requests.length, 1);
  });

  // ---- The negotiation (QuoteNegotiation, H5-1d): D11's and D12's thread and visit, D15, D17.
  test('THE THREAD AND WHOSE VISIT IT IS arrive with the quote: D11 and D12 rounds in the app\'s own shape — who moved by ROLE, not account id — and `proposedByMe` as the viewer\'s answer', () async {
    final Map<String, dynamic> listed = <String, dynamic>{
      ...row(q1), 'negotiation': 'countered', 'rounds': 1,
      // ADVERSARIAL: `visit.proposedBy` and a round's `byId` are account ids the API no longer sends
      // (H5-1d). Kept, so "by ROLE, not account id" and the empty proposer below can fail.
      'visit': <String, dynamic>{'at': '2026-10-01T09:00:00.000Z', 'status': 'proposed', 'proposedBy': 'acct-c', 'proposedByMe': false},
      'thread': <Map<String, dynamic>>[
        <String, dynamic>{'ordinal': 1, 'byId': 'acct-k', 'byRole': 'customer', 'kind': 'counter', 'price': 38000, 'durationDays': 25, 'note': 'أقل قليلًا', 'at': '2026-09-27T09:00:00.000Z'},
      ],
    };
    final _Server d11 = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[listed]}), 200, headers: _json));
    final ServiceApplication q = (await d11.api().fetchQuotesOn(_project())).items.single;
    expect(q.rounds.map((QuoteRound r) => '${r.by.name}|${r.kind.name}|${r.price}|${r.durationDays}|${r.note}|${r.at}'),
        <String>['customer|counter|38000|25|أقل قليلًا|2026-09-27T09:00:00.000Z']);
    expect(q.negotiation, NegotiationStatus.countered);
    expect(<Object?>[q.visitProposedByMe, q.visitProposedBy, q.visitIsMine('')], <Object?>[false, '', false],
        reason: 'the viewer did not propose it, and no account id is read into the phone field');
    expect(q.awaitingReplyFrom(''), isTrue, reason: 'the other side proposed, so the reply is the viewer\'s');

    final _Server d12 = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{
          ..._mine, 'visitProposedByMe': true,
          // ADVERSARIAL, as above: an account id beside the role.
          'thread': <Map<String, dynamic>>[<String, dynamic>{'ordinal': 1, 'byId': 'acct-c', 'byRole': 'contractor', 'kind': 'declined', 'price': 0, 'durationDays': 0, 'note': '', 'at': '2026-09-27T10:00:00.000Z'}],
        }), 200, headers: _json));
    final ServiceApplication mine = (await d12.api().fetchMyQuote(_project(), contractorPhone: _me))!;
    expect(<Object?>[mine.apiId, mine.visitProposedByMe, mine.visitIsMine(_me), mine.rounds.single.by.name],
        <Object?>['01a0c1d2-0000-7000-8000-00000000ef01', true, true, 'contractor'], reason: 'D12\'s id is the address a round is filed by');
  });

  // ---- D18 (offrw B6b): ONE quote with its negotiation, the read the hire's check makes in place of paging the list.
  Map<String, dynamic> d18(String id, {int price = 38000}) => <String, dynamic>{
        'quote': <String, dynamic>{...row(id), 'negotiation': 'countered', 'rounds': 1, 'price': price, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31'},
        'rounds': <Map<String, dynamic>>[
          <String, dynamic>{'ordinal': 1, 'byId': 'acct-k', 'byRole': 'customer', 'kind': 'counter', 'price': price, 'durationDays': 0, 'note': 'أقل قليلًا', 'at': '2026-09-27T09:00:00.000Z'},
        ],
        'changes': <Map<String, dynamic>>[
          <String, dynamic>{'ordinal': 1, 'kind': 'priced', 'changed': <String>['price'], 'price': price, 'message': null, 'warranty': null, 'at': '2026-09-27T10:00:00.000Z'},
        ],
        'schedule': <Map<String, dynamic>>[
          <String, dynamic>{
            'ordinal': 1, 'kind': 'proposed', 'by': 'contractor', 'startsOn': '2026-12-05', 'endsOn': '2026-12-25', 'wasStartsOn': null,
            'wasEndsOn': null, 'shiftDays': null, 'stageDates': null, 'note': 'نبدأ بعد الإجازة', 'at': '2026-09-27T11:00:00.000Z',
          },
        ],
      };

  test('D18, SIGNED, by the project\'s AND the quote\'s address: the quote as D11 brings the same row — its rounds (D18\'s `rounds` is D11\'s `thread`), its steps and its schedule talk', () async {
    final _Server s = _Server(answer: (_) => http.Response(jsonEncode(d18(q1)), 200, headers: _json));
    final ServiceApplication q = (await s.api().fetchQuoteOn(_project(), quote(q1)))!;
    final http.Request req = s.requests.single;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['GET', '/api/v1/requests/$_p1/applications/$q1', 'Bearer acc']);
    expect(<Object?>[q.apiId, q.contractorId, q.contractorName, q.price, q.startsOn, q.endsOn], <Object?>[q1, 'c-$q1', 'مقاول $q1', 38000, '2026-12-01', '2026-12-31']);
    expect(q.rounds.map((QuoteRound r) => '${r.by.name}|${r.kind.name}|${r.price}|${r.note}'), <String>['customer|counter|38000|أقل قليلًا'],
        reason: 'the rounds sit beside the row on D18 and inside it, as `thread`, on D11: the app reads one shape');
    expect(q.changes.map((OfferChange c) => c.kind), <OfferChangeKind>[OfferChangeKind.priced]);
    expect(q.schedule.map((ScheduleRound r) => '${r.kind.name}|${r.by.name}|${r.startsOn}|${r.endsOn}'), <String>['proposed|contractor|2026-12-05|2026-12-25']);
    expect(q.contractorPhone, '', reason: 'the API sends a customer no contractor\'s phone');
    // THE SAME ROW THROUGH D11 reads the same offer: what the hire's check compares against (hireOfferMoved) is one shape.
    final Map<String, dynamic> listed = <String, dynamic>{
      ...(d18(q1)['quote'] as Map<String, dynamic>),
      'thread': d18(q1)['rounds'], 'changes': d18(q1)['changes'], 'schedule': d18(q1)['schedule'],
    };
    final _Server d11 = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[listed]}), 200, headers: _json));
    final ServiceApplication viaList = (await d11.api().fetchQuotesOn(_project())).items.single;
    expect(<Object?>[q.price, q.rounds.length, q.scheduleRead, q.startsOn, q.endsOn, q.status, q.negotiation, q.changes.length],
        <Object?>[viaList.price, viaList.rounds.length, viaList.scheduleRead, viaList.startsOn, viaList.endsOn, viaList.status, viaList.negotiation, viaList.changes.length],
        reason: '`changes.length` too (offrw B7 review B, HIGH-1): the hire\'s check compares it, and a D18 that read none against a D11 that read one would refuse every hire');
  });

  test('D18: one answer for «not yours», «not on this project» and «not there» — 404 — is null; a row with no address asks nothing; ANY OTHER FAILURE IS RAISED, and an answer with no quote in it is no answer', () async {
    final _Server none = _Server();
    expect(await none.api().fetchQuoteOn(_project(), quote(q1)), isNull);
    expect(await none.api().fetchQuoteOn(_project(apiId: ''), quote(q1)), isNull);
    expect(await none.api().fetchQuoteOn(_project(), quote('')), isNull);
    expect(none.requests.length, 1, reason: 'a project or a quote the API did not answer has no address to ask by');
    final _Server down = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'unavailable'}}), 503, headers: _json));
    await expectLater(down.api().fetchQuoteOn(_project(), quote(q1)), throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 503)),
        reason: 'the hire fails closed on a read that failed as it does on one that found nothing, but the two are not the same answer here');
    final _Server empty = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'rounds': <dynamic>[]}), 200, headers: _json));
    expect(await empty.api().fetchQuoteOn(_project(), quote(q1)), isNull);
  });

  test('D15, SIGNED, by the quote\'s address: a counter sends its PRICE and note — never days (the door writes none, 0512); an acceptance '
      'sends its KIND (and its optional note) — a number of its own is refused (0263); a refusal sends no number', () async {
    final List<Map<String, dynamic>> bodies = <Map<String, dynamic>>[];
    final _Server s = _Server(answer: (http.Request req) {
      bodies.add(jsonDecode(req.body) as Map<String, dynamic>);
      return http.Response(jsonEncode(<String, dynamic>{'negotiation': 'countered'}), 200, headers: _json);
    });
    final QuotesApi api = s.api();
    final ServiceApplication q = quote(q1);
    QuoteRound round(RoundKind kind, {num price = 0, int days = 0, String note = ''}) =>
        QuoteRound(by: RoundBy.customer, kind: kind, price: price, durationDays: days, note: note, at: 'x');
    await api.fileRound(_project(), q, round(RoundKind.counter, price: 38000, days: 25, note: 'أقل قليلًا'), NegotiationStatus.countered);
    await api.fileRound(_project(), q, round(RoundKind.accepted, price: 38000, days: 25), NegotiationStatus.agreed);
    await api.fileRound(_project(), q, round(RoundKind.accepted, note: 'موافق'), NegotiationStatus.agreed);
    await api.fileRound(_project(), q, round(RoundKind.declined, price: 5, days: 9, note: 'لا يناسبني'), NegotiationStatus.declined);
    final http.Request req = s.requests.first;
    expect(<Object?>[req.method, req.url.path, req.headers['authorization']],
        <Object?>['POST', '/api/v1/requests/$_p1/applications/$q1/rounds', 'Bearer acc']);
    expect(bodies, <Map<String, dynamic>>[
      <String, dynamic>{'kind': 'counter', 'price': 38000, 'note': 'أقل قليلًا'},
      <String, dynamic>{'kind': 'accepted'},
      <String, dynamic>{'kind': 'accepted', 'note': 'موافق'},
      <String, dynamic>{'kind': 'declined', 'note': 'لا يناسبني'},
    ]);
  });

  test('D15 WITH THE AMOUNTS (0512; the owner, 18 Nov 2026): the contractor\'s counter and acceptance carry each milestone\'s KEY and AMOUNT '
      'and nothing else — a title, a date, a note or a day count could never be overwritten by a re-split from a stale page — and '
      'their parts by 1-based place; a refusal never does; a round given none sends none', () async {
    final List<Map<String, dynamic>> bodies = <Map<String, dynamic>>[];
    final _Server s = _Server(answer: (http.Request req) {
      bodies.add(jsonDecode(req.body) as Map<String, dynamic>);
      return http.Response(jsonEncode(<String, dynamic>{'negotiation': 'countered'}), 200, headers: _json);
    });
    final QuotesApi api = s.api();
    final ServiceApplication q = quote(q1);
    final List<ProposedStage> split = <ProposedStage>[
      ProposedStage(id: 'k1', title: 'الحفر', amount: 12000, durationDays: 5, note: 'حفر وصب', endsOn: '2026-12-10'),
      ProposedStage(id: 'k2', title: 'التشطيب', amount: 26000),
    ];
    QuoteRound round(RoundKind kind, {num price = 0, String note = ''}) =>
        QuoteRound(by: RoundBy.contractor, kind: kind, price: price, note: note, at: 'x');
    await api.fileRound(_project(), q, round(RoundKind.counter, price: 38000, note: 'بعد المعاينة'), NegotiationStatus.countered,
        stages: split, lineAmounts: <num>[20000, 18000], seenRounds: 3);
    await api.fileRound(_project(), q, round(RoundKind.accepted, price: 38000), NegotiationStatus.agreed, stages: split, seenRounds: 4);
    await api.fileRound(_project(), q, round(RoundKind.declined), NegotiationStatus.declined, stages: split, lineAmounts: <num>[1], seenRounds: 5);
    await api.fileRound(_project(), q, round(RoundKind.counter, price: 39000, note: 'أخيرًا'), NegotiationStatus.countered);
    final List<Map<String, dynamic>> amounts = <Map<String, dynamic>>[
      <String, dynamic>{'stageKey': 'k1', 'amount': 12000},
      <String, dynamic>{'stageKey': 'k2', 'amount': 26000},
    ];
    expect(bodies, <Map<String, dynamic>>[
      <String, dynamic>{
        'kind': 'counter', 'price': 38000, 'note': 'بعد المعاينة', 'stageAmounts': amounts, 'seenRounds': 3,
        'lineAmounts': <Map<String, dynamic>>[
          <String, dynamic>{'ordinal': 1, 'amount': 20000},
          <String, dynamic>{'ordinal': 2, 'amount': 18000},
        ],
      },
      <String, dynamic>{'kind': 'accepted', 'stageAmounts': amounts, 'seenRounds': 4},
      <String, dynamic>{'kind': 'declined', 'seenRounds': 5},
      <String, dynamic>{'kind': 'counter', 'price': 39000, 'note': 'أخيرًا'},
    ]);
    for (final Map<String, dynamic> b in bodies) {
      expect(b.containsKey('proposedStages'), isFalse, reason: 'the old whole-list body is not the app\'s any more');
      expect(b.containsKey('durationDays'), isFalse);
    }
  });

  group('«حدد السعر», «تحديث التفاصيل» and the re-split (0513)', () {
    const Map<String, dynamic> priced = <String, dynamic>{
      'ordinal': 1, 'kind': 'priced', 'changed': <String>['price', 'period'], 'price': 42000, 'startsOn': '2026-12-01',
      'endsOn': '2026-12-31', 'message': null, 'warranty': null, 'at': '2026-11-24T09:00:00.000Z',
    };
    http.Response ok(http.Request _) =>
        http.Response(jsonEncode(<String, dynamic>{'id': 'q', 'changes': <Map<String, dynamic>>[priced]}), 200, headers: _json);

    test('POST …/me/price carries only what the draft names, in D13\'s own item shapes; the answer is the offer\'s whole list of steps', () async {
      final _Server s = _Server(answer: ok);
      final List<OfferChange> changes = await s.api().setPrice(
          _project(),
          OfferPriceDraft(
            price: 42000, priceMode: QuotePriceMode.parts,
            priceLines: const <QuotePriceLine>[QuotePriceLine(label: 'المصنعية', amount: 30000), QuotePriceLine(label: 'المواد', amount: 12000)],
            startsOn: '2026-12-01', endsOn: '2026-12-31',
            stages: <ProposedStage>[ProposedStage(id: 'k1', title: 'الحفر', amount: 42000, endsOn: '2026-12-31')],
          ));
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']],
          <Object?>['POST', '/api/v1/requests/$_p1/applications/me/price', 'Bearer acc']);
      final Map<String, dynamic> body = jsonDecode(req.body) as Map<String, dynamic>;
      expect(body.keys.toSet(), <String>{'price', 'priceMode', 'priceLines', 'startsOn', 'endsOn', 'proposedStages'});
      expect(body['priceMode'], 'parts');
      expect(body['priceLines'], <Map<String, dynamic>>[
        <String, dynamic>{'label': 'المصنعية', 'amount': 30000},
        <String, dynamic>{'label': 'المواد', 'amount': 12000},
      ]);
      expect((body['proposedStages'] as List<dynamic>).single,
          <String, dynamic>{'stageKey': 'k1', 'title': 'الحفر', 'amount': 42000, 'durationDays': 0, 'note': '', 'endsOn': '2026-12-31'});
      expect(changes.single.kind, OfferChangeKind.priced);
      expect(changes.single.startsOn, DateTime.utc(2026, 12, 1));
      // A period alone sends no price, no lines, no mode.
      await s.api().setPrice(_project(), const OfferPriceDraft(startsOn: '2026-12-01', endsOn: '2026-12-31'));
      expect((jsonDecode(s.requests.last.body) as Map<String, dynamic>).keys.toSet(), <String>{'startsOn', 'endsOn'});
    });

    test('PATCH …/me/details carries only what changed — never a start date, an amount or a price — and \'\' clears a warranty', () async {
      final _Server s = _Server(answer: ok);
      await s.api().setDetails(
          _project(),
          const OfferDetailsDraft(
            message: 'أنفذ العمل بمواد من الدرجة الأولى', warranty: '',
            stageTitles: <({String stageKey, String title})>[(stageKey: 'k1', title: 'الأساسات')],
            lineLabels: <({int ordinal, String label})>[(ordinal: 1, label: 'المواد')],
          ));
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path], <Object?>['PATCH', '/api/v1/requests/$_p1/applications/me/details']);
      final Map<String, dynamic> body = jsonDecode(req.body) as Map<String, dynamic>;
      expect(body, <String, dynamic>{
        'message': 'أنفذ العمل بمواد من الدرجة الأولى', 'warranty': '',
        'stageTitles': <Map<String, dynamic>>[<String, dynamic>{'stageKey': 'k1', 'title': 'الأساسات'}],
        'lineLabels': <Map<String, dynamic>>[<String, dynamic>{'ordinal': 1, 'label': 'المواد'}],
      });
      for (final String forbidden in <String>['startsOn', 'endsOn', 'price', 'amount', 'stageAmounts', 'lineAmounts']) {
        expect(body.containsKey(forbidden), isFalse, reason: forbidden);
      }
      await s.api().setDetails(_project(), const OfferDetailsDraft(warranty: 'سنة'));
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'warranty': 'سنة'});
    });

    test('POST …/me/amounts carries the milestones\' amounts by key and the parts\' by place, and nothing else', () async {
      final _Server s = _Server(answer: ok);
      await s.api().resplit(_project(),
          stageAmounts: <StageAmount>[(stageKey: 'k1', amount: 10), (stageKey: 'k2', amount: 29)], lineAmounts: <num>[15, 24]);
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path], <Object?>['POST', '/api/v1/requests/$_p1/applications/me/amounts']);
      expect(jsonDecode(req.body), <String, dynamic>{
        'stageAmounts': <Map<String, dynamic>>[
          <String, dynamic>{'stageKey': 'k1', 'amount': 10},
          <String, dynamic>{'stageKey': 'k2', 'amount': 29},
        ],
        'lineAmounts': <Map<String, dynamic>>[
          <String, dynamic>{'ordinal': 1, 'amount': 15},
          <String, dynamic>{'ordinal': 2, 'amount': 24},
        ],
      });
      await s.api().resplit(_project(), stageAmounts: <StageAmount>[(stageKey: 'k1', amount: 39)]);
      expect((jsonDecode(s.requests.last.body) as Map<String, dynamic>).keys, <String>['stageAmounts']);
    });

    test('A REFUSAL is the server\'s, left as it named it — the status and the reason a page decides by (a 409 and a 429 differ)', () async {
      Future<ApiException> refused(int status, String code, {String? reason, bool details = false}) async {
        final _Server s = _Server(answer: (_) => http.Response(
            jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status, headers: _json));
        try {
          if (details) {
            await s.api().setDetails(_project(), const OfferDetailsDraft(warranty: 'x'));
          } else {
            await s.api().setPrice(_project(), const OfferPriceDraft(price: 1));
          }
        } on ApiException catch (e) {
          return e;
        }
        throw StateError('not refused');
      }

      final ApiException moved = await refused(409, 'conflict', reason: 'already_priced');
      expect(<Object?>[moved.status, moved.code, moved.reason], <Object?>[409, 'conflict', 'already_priced']);
      final ApiException meter = await refused(429, 'details_limit', details: true);
      expect(<Object?>[meter.status, meter.code], <Object?>[429, 'details_limit']);
    });
  });

  test('D17, SIGNED: a proposal sends its moment as UTC; an answer sends the move alone — the moment is the proposal\'s', () async {
    final List<http.Request> seen = <http.Request>[];
    final _Server s = _Server(answer: (http.Request req) {
      seen.add(req);
      return http.Response(jsonEncode(<String, dynamic>{'status': 'proposed'}), 200, headers: _json);
    });
    final DateTime local = DateTime(2026, 10, 1, 9);
    await s.api().setVisit(_project(), quote(q1), status: SiteVisitStatus.proposed, visitAt: local.toIso8601String(), proposedBy: '');
    await s.api().setVisit(_project(), quote(q1), status: SiteVisitStatus.confirmed, visitAt: local.toIso8601String(), proposedBy: '');
    expect(<Object?>[seen.first.method, seen.first.url.path], <Object?>['PUT', '/api/v1/requests/$_p1/applications/$q1/visit']);
    expect(jsonDecode(seen.first.body), <String, dynamic>{'status': 'proposed', 'visitAt': local.toUtc().toIso8601String()});
    // Whatever zone this machine is in: a local moment's ISO text has no zone, and the API would
    // read it as the server's. Sent, it is UTC.
    expect((jsonDecode(seen.first.body) as Map<String, dynamic>)['visitAt'], endsWith('Z'));
    expect(jsonDecode(seen.last.body), <String, dynamic>{'status': 'confirmed'});
  });

  test('A ROUND OR A VISIT REFUSED is the server\'s, left as it named it; a quote with no address is refused before anything is sent', () async {
    final _Server s = _Server(answer: (_) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'rounds_full'}}), 409, headers: _json));
    final QuoteRound counter = QuoteRound(by: RoundBy.customer, kind: RoundKind.counter, price: 1, at: 'x');
    await expectLater(s.api().fileRound(_project(), quote(q1), counter, NegotiationStatus.countered),
        throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'rounds_full')));
    await expectLater(s.api().fileRound(_project(), quote(''), counter, NegotiationStatus.countered), throwsA(isA<StateError>()));
    await expectLater(s.api().setVisit(_project(apiId: ''), quote(q1), status: SiteVisitStatus.confirmed, visitAt: '', proposedBy: ''),
        throwsA(isA<StateError>()));
    expect(s.requests.length, 1);
  });
}
