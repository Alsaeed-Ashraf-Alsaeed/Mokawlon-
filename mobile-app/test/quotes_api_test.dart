// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A contractor's own quote over the API (H5-1b-3): D12 read into the app's own quote, D13 sent as
// the draft's TERMS key for key and nothing about their standing, both signed and by the project's
// address; a refusal left as the server named it; and what the store does besides the write.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee01';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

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

  QuotesApi api() => QuotesApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: MemoryTokenStore(_live()),
        client: MockClient((http.Request req) async {
          requests.add(req);
          return answer?.call(req) ?? http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
        }),
      ));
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
      // Written out, not read from the mapper: the route's own list (`additionalProperties: false`).
      expect(body.keys.toSet(), <String>{
        'message', 'price', 'durationDays', 'validDays', 'materials', 'vat', 'vatRate',
        'costLabour', 'costMaterials', 'costEquipment', 'costOther', 'proposedStages',
      });
      expect(<Object?>[body['materials'], body['vat'], body['validDays']], <Object?>['included', 'excluded', 400]);
      expect(body['proposedStages'], <Map<String, dynamic>>[
        <String, dynamic>{'stageKey': 'p1', 'title': 'الأساسات', 'amount': 20000, 'durationDays': 10, 'note': 'حفر'},
      ]);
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

  test('WHAT THE API DOES BESIDES THE WRITE: it tells the customer and times the response itself, and this build does not negotiate through it yet', () {
    final QuotesApi api = _Server().api();
    expect(<bool>[api.tellsTheCustomer, api.timesTheResponse, api.negotiates], <bool>[true, true, false]);
  });
}
