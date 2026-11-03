// «عروضي» and one of mine whole, over the API (H4d-2): the cards in every state, the detail with
// each photograph's upload beside its address, as the signed-in seller.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001';
const String _id = '01a0c1d2-0000-7000-8000-00000000aaaa';
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'العليا'}],
};

Map<String, dynamic> _card({required String id, String status = 'pending', bool isActive = true, String reviewNote = ''}) => <String, dynamic>{
      'id': id, 'slug': 's-$id', 'title': 'أسمنت للبيع', 'categoryKey': 'cement', 'offerType': 'sale', 'offerGroup': 'sale',
      'price': 100, 'priceText': '', 'status': status, 'reviewNote': reviewNote, 'dealStatus': 'available',
      'isActive': isActive, 'ownerVisible': true, 'coverImage': 'https://files.mokawlon.com/public/images/t2_$id.webp',
      'photos': 2, 'postedAt': '2026-09-24T10:00:00.000Z', 'expiresAt': null,
    };

Map<String, dynamic> _detail() => <String, dynamic>{
      ..._card(id: _id, status: 'rejected', isActive: false, reviewNote: 'الصور غير واضحة'),
      'description': 'خمسون كيساً', 'contactPhone': '+966552170078', 'condition': 'isNew', 'brand': 'اليمامة', 'model': '',
      'quantity': 50, 'minOrder': 5, 'unitKey': 'كيس', 'unitRaw': null, 'priceUnit': 'perUnit', 'priceNegotiable': true,
      'vatIncluded': false, 'cityId': 7, 'districtId': 3, 'locationUrl': '', 'deliveryScope': 'city',
      'specs': <String, dynamic>{'brandOrigin': 'محلي'},
      'photos': <Map<String, dynamic>>[
        <String, dynamic>{'uploadId': _u1, 'url': 'https://files.mokawlon.com/public/images/t2_a.webp'},
        <String, dynamic>{'uploadId': null, 'url': 'https://storage.googleapis.com/x/images/old.jpg'},  // migrated: an address alone
      ],
    };

class _Server {
  final List<http.Request> requests = <http.Request>[];
  /// «عروضي»'s cards when a test serves its own; the three below otherwise.
  List<Map<String, dynamic>>? cards;
  ListingsOwnerApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        final String p = req.url.path;
        if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (p.endsWith('/me/listings')) {
          return http.Response(jsonEncode(<String, dynamic>{'items': cards ?? <Map<String, dynamic>>[
            _card(id: 'p1'), _card(id: 'r1', status: 'rejected', isActive: false, reviewNote: 'الصور غير واضحة'), _card(id: 'a1', status: 'approved', isActive: false),
          ]}), 200, headers: _json);
        }
        if (p.endsWith('/me/listings/$_id')) return http.Response(jsonEncode(_detail()), 200, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found', 'field': 'id'}}), 404, headers: _json);
      }),
    );
    return ListingsOwnerApi(client, PlacesApi(client));
  }
}

void main() {
  test('«عروضي»: GET /me/listings as the signed-in seller, the cards in every state — status, paused, the review note — cover as the picture, one page', () async {
    final _Server s = _Server();
    final ListingsPage page = await s.api().fetchMine('+966552170078');
    final http.Request get = s.requests.firstWhere((http.Request r) => r.url.path.endsWith('/me/listings'));
    expect(get.headers['authorization'], 'Bearer acc');
    expect(get.url.queryParameters['limit'], '50');
    expect(page.listings.map((Listing l) => l.id), <String>['p1', 'r1', 'a1']);
    // The owner IS the bearer (rev, H4h-1 H1): the page decides "is this mine" by this phone.
    expect(page.listings.map((Listing l) => l.ownerPhone).toSet(), <String>{'+966552170078'});
    expect(page.listings.map((Listing l) => l.status.name), <String>['pending', 'rejected', 'approved'],
        reason: 'the public reader says approved for every row; the owner\'s reader must not');
    expect(page.listings.map((Listing l) => l.isActive), <bool>[true, false, false]);
    expect(page.listings[1].reviewNote, 'الصور غير واضحة');
    expect(page.listings.first.images, <String>['https://files.mokawlon.com/public/images/t2_p1.webp']);
    expect(<Object?>[page.exhausted, page.cursor], <Object?>[true, null], reason: 'H9 pages nothing yet, and this says so');
    // A next page is the end, without a request.
    final int before = s.requests.length;
    expect((await s.api().fetchMine('+966552170078', startAfter: const PageCursor('x'))).exhausted, isTrue);
    expect(s.requests.length, before, reason: 'a "more" the API cannot answer must not cost a request');
  });

  test('one of mine, whole: every field, and each photograph\'s upload beside its address — null where the migration left an address alone', () async {
    final _Server s = _Server();
    final Listing whole = (await s.api().fetchMineDetail(_id, phone: '+966552170078'))!;
    expect(whole.ownerPhone, '+966552170078', reason: 'an owner row left the owner empty — the seller is a stranger on their own page');
    expect(s.requests.last.url.path, '/api/v1/me/listings/$_id');
    expect(s.requests.last.headers['authorization'], 'Bearer acc');
    expect(<Object?>[whole.id, whole.status.name, whole.isActive, whole.reviewNote], <Object?>[_id, 'rejected', false, 'الصور غير واضحة']);
    expect(<Object?>[whole.description, whole.brand, whole.unit, whole.city, whole.district], <Object?>['خمسون كيساً', 'اليمامة', 'كيس', 'الرياض', 'العليا']);
    expect(whole.specs, <String, dynamic>{'brandOrigin': 'محلي'});
    expect(whole.images, <String>['https://files.mokawlon.com/public/images/t2_a.webp', 'https://storage.googleapis.com/x/images/old.jpg']);
    expect(whole.uploadIds, <String?>[_u1, null]);
  });

  test('a listing that is not mine, or none, is null — the same answer', () async {
    expect(await _Server().api().fetchMineDetail('01a0c1d2-0000-7000-8000-0000000000ff', phone: '+966552170078'), isNull);
    expect(await _Server().api().fetchMineDetail('', phone: '+966552170078'), isNull);
  });

  test('a FULL page is truncated: H9 takes a limit and no cursor, so fifty rows say nothing of a fifty-first (rev22, N-c)', () async {
    Future<ListingsPage> serve(int n) =>
        (_Server()..cards = <Map<String, dynamic>>[for (int i = 0; i < n; i++) _card(id: 'n$i')]).api().fetchMine('+966552170078');
    final List<ListingsPage> pages = <ListingsPage>[await serve(50), await serve(49), await serve(0)];
    expect(<Object>[for (final ListingsPage p in pages) <Object>[p.listings.length, p.truncated, p.exhausted]],
        <Object>[<Object>[50, true, true], <Object>[49, false, true], <Object>[0, false, true]]);
  });
}
