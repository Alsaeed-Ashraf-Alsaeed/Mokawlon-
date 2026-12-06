// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PWR5-CPM, «THE MODERATORS' NOTE IS CUT IN CODE POINTS» (CP-UNITS), the SEND half: the six queue clients that carry a moderator's note to its route (ads, complaints,
// properties, reports, requests, verification) cut the note with `cutText`, which counts UTF-16 units, while every one of the routes counts CODE POINTS (Ajv `maxLength`).
// An emoji is one code point and two units, so a note of 151 to `noteMax` emoji, which the box now accepts, went out as half of them. Each client now cuts with
// `cutTextToCodePoints` (goods' model, `ListingQueueApi.decide`, IN-2).
//
// One test per client, the real client over a real `ApiClient` (a recording `MockClient`): five spaces, then `noteMax` emoji, then one more emoji, is TRIMMED first and then
// cut to exactly `noteMax` emoji in the body, and every other key of the body is what the client sends. EVERY NUMBER IS A LITERAL, the route's: the constants the clients
// carry are not read here. (The moderators' boxes that write these notes are proved by `moderator_note_box_support.dart`'s `noteBoxTests`, called from each queue's own test file.)
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/ad_queue_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/complaint_queue_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/report_queue_api.dart';
import 'package:real_state/data/api/request_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/api/verification_queue_api.dart';
import 'package:real_state/data/models/complaint.dart';
import 'package:real_state/data/models/verification.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _id = '01a0c1d2-0000-7000-8000-0000000ab001';

/// The server: it answers every request with an empty object (and an empty complaint, for the complaints' door), and keeps what it was sent.
class _Wire {
  final List<http.Request> requests = <http.Request>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2030, 12, 31))),
    client: MockClient((http.Request req) async {
      requests.add(req);
      return http.Response(jsonEncode(<String, dynamic>{'complaint': <String, dynamic>{}}), 200, headers: _json);
    }),
  );

  Map<String, dynamic> get body => jsonDecode(requests.last.body) as Map<String, dynamic>;
}

/// What a moderator writes: five spaces in front, [n] emoji and one more, which is the one too many.
String _padded(int n) => '     ${List<String>.filled(n + 1, '😀').join()}';

String _emoji(int n) => List<String>.filled(n, '😀').join();

/// The note in the body is exactly [n] emoji: [n] code points, and not one of them split. The long strings are compared as a fact (`isTrue`), so a failure says
/// how many code points went out and does not print them; [others] is every other key of the body, as the client sends it.
void _expectEmoji(Map<String, dynamic> body, int n, Map<String, dynamic> others) {
  final String note = body['note'] as String;
  expect(note.runes.length, n, reason: 'the note was cut in UTF-16 units: an emoji counts two there and one at the route, so half of them went out');
  expect(note == _emoji(n), isTrue, reason: 'what was sent is not $n whole emoji');
  expect(<String, dynamic>{...body}..remove('note'), others);
}

void main() {
  group('THE NOTE OF EVERY QUEUE\'S VERDICT IS CUT TO THE ROUTE\'S CODE POINTS (CP-UNITS)', () {
    test('ads (I11, `note` maxLength 300): 300 emoji of 301 go out whole, after the spaces are trimmed; the other keys are as they were', () async {
      final _Wire w = _Wire();
      final AdQueueApi api = AdQueueApi(w.client, PlacesApi(w.client), TradesApi(w.client));
      await api.decide(_id, approve: false, seen: 'pending', note: _padded(300));
      expect(w.requests.last.url.path, '/api/v1/admin/ads/$_id/decision');
      _expectEmoji(w.body, 300, <String, dynamic>{'status': 'rejected', 'seenStatus': 'pending'});
      await api.decide(_id, approve: false, seen: 'pending', note: '     ${'س' * 301}');
      expect(w.body['note'], 'س' * 300, reason: 'CONTROL: letters of one unit are cut at 300 either way');
    });

    test('complaints (Q9, `note` maxLength 1000): 1000 emoji of 1001 go out whole; the status, the action and the status seen are as they were', () async {
      final _Wire w = _Wire();
      final ComplaintQueueApi api = ComplaintQueueApi(w.client);
      await api.decide('C-1', status: ComplaintStatus.resolved, action: ComplaintAction.adRemoved, seen: 'inReview', note: _padded(1000));
      expect(w.requests.last.url.path, '/api/v1/admin/complaints/C-1/decision');
      _expectEmoji(w.body, 1000, <String, dynamic>{'status': 'resolved', 'action': 'adRemoved', 'seenStatus': 'inReview'});
      await api.decide('C-1', status: ComplaintStatus.resolved, action: ComplaintAction.adRemoved, seen: 'inReview', note: '     ${'س' * 1001}');
      expect(w.body['note'], 'س' * 1000, reason: 'CONTROL');
    });

    test('properties (G14, `note` maxLength 300): 300 emoji of 301 go out whole in a refusal; the status and the status seen are as they were', () async {
      final _Wire w = _Wire();
      final PropertyQueueApi api = PropertyQueueApi(w.client, PlacesApi(w.client));
      await api.decide(_id, approve: false, seen: 'pending', note: _padded(300));
      expect(w.requests.last.url.path, '/api/v1/admin/properties/$_id/decision');
      _expectEmoji(w.body, 300, <String, dynamic>{'status': 'rejected', 'seenStatus': 'pending'});
      await api.decide(_id, approve: false, seen: 'pending', note: '     ${'س' * 301}');
      expect(w.body['note'], 'س' * 300, reason: 'CONTROL');
    });

    test('reports (O3, `note` maxLength 300): 300 emoji of 301 go out whole; the status and the status seen are as they were, and no takedown is asked', () async {
      final _Wire w = _Wire();
      final ReportQueueApi api = ReportQueueApi(w.client);
      await api.decide(_id, resolved: true, seen: 'pending', note: _padded(300));
      expect(w.requests.last.url.path, '/api/v1/admin/reports/$_id/resolve');
      _expectEmoji(w.body, 300, <String, dynamic>{'status': 'resolved', 'seenStatus': 'pending'});
      await api.decide(_id, resolved: true, seen: 'pending', note: '     ${'س' * 301}');
      expect(w.body['note'], 'س' * 300, reason: 'CONTROL');
    });

    test('requests (D21, `note` maxLength 500): 500 emoji of 501 go out whole in a refusal; the status and the status seen are as they were', () async {
      final _Wire w = _Wire();
      final RequestQueueApi api = RequestQueueApi(w.client, PlacesApi(w.client), TradesApi(w.client));
      await api.decide(_id, publish: false, seen: 'pending', note: _padded(500));
      expect(w.requests.last.url.path, '/api/v1/admin/requests/$_id/decision');
      _expectEmoji(w.body, 500, <String, dynamic>{'status': 'rejected', 'seenStatus': 'pending'});
      await api.decide(_id, publish: false, seen: 'pending', note: '     ${'س' * 501}');
      expect(w.body['note'], 'س' * 500, reason: 'CONTROL');
    });

    test('verification (P5, `note` maxLength 500): 500 emoji of 501 go out whole in a refusal; the status, the submission and the status seen are as they were', () async {
      final _Wire w = _Wire();
      final VerificationQueueApi api = VerificationQueueApi(w.client);
      final VerificationRow row = VerificationRow.fromJson(<String, dynamic>{'accountId': _id, 'submissions': 3, 'status': 'pending'});
      await api.decide(row, approve: false, seen: 'pending', note: _padded(500));
      expect(w.requests.last.url.path, '/api/v1/admin/verification/$_id/decision');
      _expectEmoji(w.body, 500, <String, dynamic>{'status': 'rejected', 'submissions': 3, 'seenStatus': 'pending'});
      await api.decide(row, approve: false, seen: 'pending', note: '     ${'س' * 501}');
      expect(w.body['note'], 'س' * 500, reason: 'CONTROL');
    });
  });
}
