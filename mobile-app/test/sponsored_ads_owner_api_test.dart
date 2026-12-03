// «إعلاناتي» and one of mine whole, over the API (H4f-2): the cards in every state, the detail with
// each photograph's upload beside its address in either wire shape — and the ROUND TRIP: every draft
// field non-default, through the detail and back through the translation, nothing lost.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001', _u2 = '01a0c1d2-0000-7000-8000-000000000002';
const String _id = '01a0c1d2-0000-7000-8000-00000000cccc';
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 9, 'label': 'كهرباء'}],
};

Map<String, dynamic> _card({required String id, String status = 'pending', bool isActive = true, String reviewNote = '', Object? photos,
        Object? expiresAt}) => <String, dynamic>{
      'id': id, 'slug': 's-$id', 'title': 'مؤسسة الإنشاءات', 'details': 'خدمات', 'kind': 'offering', 'priceText': '١٢٥٠ ريال',
      'price': 1250, 'status': status, 'reviewNote': reviewNote, 'isActive': isActive, 'ownerVisible': true,
      'cityId': 7, 'tradeIds': <int>[3, 9],
      // The caller's own display name (0518; the owner, 25 Nov 2026, item 37): «إعلاناتي» draws it on the card.
      'publisherName': 'مؤسسة النور',
      'photos': photos ?? <Map<String, dynamic>>[<String, dynamic>{'uploadId': _u1, 'url': 'https://files.mokawlon.com/public/images/t2_$id.webp'}],
      'postedAt': '2026-09-24T10:00:00.000Z', 'expiresAt': expiresAt,
    };

/// EVERY draft field at a NON-default value.
Map<String, dynamic> _detail() => <String, dynamic>{
      ..._card(id: _id, status: 'rejected', isActive: false, reviewNote: 'الصور غير واضحة'),
      'title': 'مطلوب فريق كهرباء', 'details': 'لمشروع فيلا في الرياض', 'kind': 'seeking', 'contactPhone': '+966552170078',
      'priceText': 'حسب الاتفاق', 'tradeIds': <int>[9, 3],
      'photos': <Map<String, dynamic>>[
        <String, dynamic>{'uploadId': _u1, 'url': 'https://files.mokawlon.com/public/images/t2_a.webp'},
        <String, dynamic>{'uploadId': _u2, 'url': 'https://files.mokawlon.com/public/images/t2_b.webp'},
      ],
    };

class _Server {
  final List<http.Request> requests = <http.Request>[];
  /// «إعلاناتي»'s cards when a test serves its own; the three below otherwise.
  List<Map<String, dynamic>>? cards;
  /// The cursor the list names for its next page; null at its end.
  String? next;
  SponsoredAdsOwnerApi api({Object? cardPhotos, Object? endOfA1}) {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        final String p = req.url.path;
        if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (p.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        if (p.endsWith('/me/ads')) {
          return http.Response(jsonEncode(<String, dynamic>{'nextCursor': next, 'items': cards ?? <Map<String, dynamic>>[
            _card(id: 'p1', photos: cardPhotos), _card(id: 'r1', status: 'rejected', isActive: false, reviewNote: 'الصور غير واضحة'), _card(id: 'a1', status: 'approved', isActive: false, expiresAt: endOfA1),
          ]}), 200, headers: _json);
        }
        if (p.endsWith('/me/ads/$_id')) return http.Response(jsonEncode(_detail()), 200, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found', 'field': 'id'}}), 404, headers: _json);
      }),
    );
    return SponsoredAdsOwnerApi(client, PlacesApi(client), TradesApi(client));
  }
}

void main() {
  test('«إعلاناتي»: GET /me/ads as the signed-in publisher — every state, the review note, the trades as labels, the city as its name, the price as text, one page', () async {
    final _Server s = _Server();
    final SponsoredAdsPage page = await s.api().fetchByPublisher('+966552170078');
    final http.Request get = s.requests.firstWhere((http.Request r) => r.url.path.endsWith('/me/ads'));
    expect(<Object?>[get.headers['authorization'], get.url.queryParameters['limit']], <Object?>['Bearer acc', '50']);
    expect(page.ads.map((SponsoredAd a) => a.id), <String>['p1', 'r1', 'a1']);
    // The publisher IS the bearer (rev, H4h-1 H1): the page decides "is this mine" by this phone.
    expect(page.ads.map((SponsoredAd a) => a.publisherPhone).toSet(), <String>{'+966552170078'});
    expect(page.ads.map((SponsoredAd a) => a.publisherName).toSet(), <String>{'مؤسسة النور'}, reason: 'the owner\'s own card said «أحد المستخدمين»');
    expect(page.ads.map((SponsoredAd a) => a.publisherImageUrl).toSet(), <String>{''}, reason: 'the picture is not published (item 37 is the name)');
    expect(page.ads.map((SponsoredAd a) => a.status.name), <String>['pending', 'rejected', 'approved']);
    expect(page.ads.map((SponsoredAd a) => a.isActive), <bool>[true, false, false]);
    expect(page.ads[1].reviewNote, 'الصور غير واضحة');
    expect(<Object?>[page.ads.first.location, page.ads.first.services, page.ads.first.price], <Object?>['الرياض', <String>['سباكة', 'كهرباء'], '١٢٥٠ ريال']);
    expect(page.ads.first.images, <String>['https://files.mokawlon.com/public/images/t2_p1.webp']);
    expect(page.ads.first.uploadIds, <String?>[_u1]);
    expect(<Object?>[page.exhausted, page.cursor], <Object?>[true, null]);
  });

  test('a photograph on the wire in either shape: the bare address an older server sends is a photo with no upload', () async {
    final SponsoredAdsPage page = await _Server().api(cardPhotos: <String>['https://files.mokawlon.com/public/images/old.webp']).fetchByPublisher('x');
    expect(page.ads.first.images, <String>['https://files.mokawlon.com/public/images/old.webp']);
    expect(page.ads.first.uploadIds, <String?>[null]);
  });

  test('one of mine, whole, with each photograph\'s upload; not mine is null', () async {
    final _Server s = _Server();
    final SponsoredAd whole = (await s.api().fetchMineDetail(_id, phone: '+966552170078'))!;
    expect(whole.publisherPhone, '+966552170078', reason: 'an owner row left the publisher empty — they are a stranger on their own page');
    expect(whole.publisherName, 'مؤسسة النور');
    expect(s.requests.last.url.path, '/api/v1/me/ads/$_id');
    expect(<Object?>[whole.kind.name, whole.status.name, whole.isActive], <Object?>['seeking', 'rejected', false]);
    expect(whole.uploadIds, <String?>[_u1, _u2]);
    expect(await _Server().api().fetchMineDetail('01a0c1d2-0000-7000-8000-0000000000ff', phone: '+966552170078'), isNull);
  });

  test('THE ROUND TRIP: every draft field non-default, through the detail and back through the translation, with nothing lost', () {
    final Map<String, dynamic> sent = _detail();
    final PlaceNames names = PlaceNames.fromJson(_places);
    final TradeNames trades = TradeNames.fromJson(_trades);
    final List<AdPhoto> photos = adPhotosFromView(sent['photos']);
    final SponsoredAd whole = SponsoredAd.fromJson(adJsonFromMine(sent, names, trades, photos, phone: '+966552170078'), id: _id,
        uploadIds: <String?>[for (final AdPhoto p in photos) p.uploadId]);
    final Map<String, dynamic> body = adDraftToApi(whole, names, trades);
    final Map<String, Object?> lost = <String, Object?>{};
    for (final String k in body.keys) {
      final Object? expected = k == 'uploadIds' ? <String>[_u1, _u2] : k == 'districtId' ? null : k == 'locationUrl' ? '' : sent[k];
      if (jsonEncode(body[k]) != jsonEncode(expected)) lost[k] = <String, Object?>{'sent': expected, 'back': body[k]};
    }
    expect(lost, isEmpty, reason: 'a field the owner reader dropped becomes a default and is written back on every edit');
    expect(body.keys.length, 10, reason: 'DRAFT_BODY\'s keys, every one compared');
  });

  test('THE RUN\'S END (R22-W13-2): the wire\'s UTC instant becomes the model\'s local stamp, so a run that ended a minute ago reads ended — compared as it came, its "T" sorted after the local now\'s " ", and the run read as going until the day was out', () async {
    Future<SponsoredAd> a1Ending(Object? end) async =>
        (await _Server().api(endOfA1: end).fetchByPublisher('+966552170078')).ads.singleWhere((SponsoredAd a) => a.id == 'a1');
    final DateTime minuteAgo = DateTime.now().subtract(const Duration(minutes: 1));
    final SponsoredAd ended = await a1Ending(minuteAgo.toUtc().toIso8601String());
    expect(<Object?>[ended.expiresAt, ended.isExpired, ended.daysRemaining], <Object?>[minuteAgo.toString(), true, null]);
    final SponsoredAd going = await a1Ending(DateTime.now().add(const Duration(hours: 1)).toUtc().toIso8601String());
    expect(<Object?>[going.isExpired, going.daysRemaining], <Object?>[false, 1]);
    expect(<Object?>[(await a1Ending(null)).expiresAt, adEndFromWire(''), adEndFromWire('soon')], <Object?>['', '', 'soon'],
        reason: 'none never ends; one that does not parse is kept as it came');
  });

  test('PAGES (I8, MINE-CURSOR): the first read sends no cursor; the next sends the first page\'s nextCursor as it came; a null nextCursor is the end', () async {
    final _Server s = _Server()
      ..cards = <Map<String, dynamic>>[_card(id: 'n1')]
      ..next = 'k1|opaque/+=';
    final SponsoredAdsPage first = await s.api().fetchByPublisher('+966552170078');
    expect(<Object?>[first.ads.single.id, first.exhausted, first.cursor?.token], <Object?>['n1', false, 'k1|opaque/+=']);
    s
      ..cards = <Map<String, dynamic>>[_card(id: 'n2')]
      ..next = null;
    final SponsoredAdsPage second = await s.api().fetchByPublisher('+966552170078', startAfter: first.cursor);
    expect(<Object?>[second.ads.single.id, second.exhausted, second.cursor], <Object?>['n2', true, null]);
    final List<http.Request> reads = s.requests.where((http.Request r) => r.url.path.endsWith('/me/ads')).toList();
    expect(reads.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'k1|opaque/+='],
        reason: 'a list\'s cursor goes back to it verbatim: another list\'s, or one rebuilt, is 400 bad_cursor');
    expect(reads.map((http.Request r) => r.url.queryParameters['limit']).toSet(), <String>{'50'});
  });
}
