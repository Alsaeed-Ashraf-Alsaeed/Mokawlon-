// «عقاراتي» and one of mine whole, over the API (H4e-3): the cards in every state, the detail with
// each photograph's upload beside its address — and the ROUND TRIP: every draft field, non-default,
// through the detail and back through the translation, with nothing lost (mokawlon-c8's check).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_api.dart' show propertyJsonFromApi;
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001', _u2 = '01a0c1d2-0000-7000-8000-000000000002';
const String _id = '01a0c1d2-0000-7000-8000-00000000bbbb';
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'النرجس'}],
};

Map<String, dynamic> _card({required String id, String status = 'pending', bool isActive = true, String reviewNote = '', bool lapsed = false, Object? end}) => <String, dynamic>{
      'id': id, 'slug': 's-$id', 'title': 'فيلا للبيع', 'propertyType': 'villa', 'offerType': 'sale', 'offerGroup': 'sale',
      'price': 1800000, 'status': status, 'reviewNote': reviewNote, 'dealStatus': 'available', 'isActive': isActive, 'ownerVisible': true,
      'adLicenseNumber': '7000012345', 'adLicenseExpiry': lapsed ? '2020-01-01' : '2027-09-24', 'licenceLapsed': lapsed,
      'coverImage': 'https://files.mokawlon.com/public/images/t2_$id.webp', 'photos': 3, 'postedAt': '2026-09-24T10:00:00.000Z', 'expiresAt': end,
    };

/// EVERY draft field at a NON-default value: what the detail must carry, and what the translation
/// must give back unchanged — a field the reader dropped would become a model default and be written
/// back on every edit, silently.
Map<String, dynamic> _detail() => <String, dynamic>{
      ..._card(id: _id, status: 'rejected', isActive: false, reviewNote: 'الرخصة غير واضحة'),
      'offerType': 'monthlyRent', 'offerGroup': 'rent', 'advertiserRole': 'agent',
      'description': 'أربع غرف ومجلس وحوش', 'contactPhone': '+966552170078',
      'cityId': 7, 'districtId': 3, 'lat': 24.7136, 'lng': 46.6753,
      'locationUrl': 'https://maps.google.com/?q=24.7136,46.6753', 'nationalAddress': 'RRRD1234',
      'area': 420, 'price': 12500, 'priceNegotiable': true,
      'adLicenseNumber': '7000012345', 'adLicenseExpiry': '2027-09-24', 'falLicenseNumber': '1200045678',
      'extraLicenseNumber': '9900011', 'hasDisputes': true, 'rightsNotes': 'حق انتفاع قائم',
      'specs': <String, dynamic>{'rooms': 4, 'furnished': true},
      'photos': <Map<String, dynamic>>[
        <String, dynamic>{'uploadId': _u1, 'url': 'https://files.mokawlon.com/public/images/t2_a.webp'},
        <String, dynamic>{'uploadId': _u2, 'url': 'https://files.mokawlon.com/public/images/t2_b.webp'},
        <String, dynamic>{'uploadId': null, 'url': 'https://storage.googleapis.com/x/images/old.jpg'},  // migrated: an address alone
      ],
    };

class _Server {
  final List<http.Request> requests = <http.Request>[];
  /// «عقاراتي»'s cards when a test serves its own; the three below otherwise.
  List<Map<String, dynamic>>? cards;
  /// The cursor the list names for its next page; null at its end.
  String? next;
  PropertiesOwnerApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        final String p = req.url.path;
        if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (p.endsWith('/me/properties')) {
          return http.Response(jsonEncode(<String, dynamic>{'nextCursor': next, 'items': cards ?? <Map<String, dynamic>>[
            _card(id: 'p1'), _card(id: 'r1', status: 'rejected', isActive: false, reviewNote: 'الرخصة غير واضحة'), _card(id: 'a1', status: 'approved', isActive: false, lapsed: true),
          ]}), 200, headers: _json);
        }
        if (p.endsWith('/me/properties/$_id')) return http.Response(jsonEncode(_detail()), 200, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found', 'field': 'id'}}), 404, headers: _json);
      }),
    );
    return PropertiesOwnerApi(client, PlacesApi(client));
  }
}

void main() {
  test('«عقاراتي»: GET /me/properties as the signed-in advertiser — the cards in every state, the review note, the licence, one page', () async {
    final _Server s = _Server();
    final PropertiesPage page = await s.api().fetchByOwner('+966552170078');
    final http.Request get = s.requests.firstWhere((http.Request r) => r.url.path.endsWith('/me/properties'));
    expect(<Object?>[get.headers['authorization'], get.url.queryParameters['limit']], <Object?>['Bearer acc', '50']);
    expect(page.properties.map((Property p) => p.id), <String>['p1', 'r1', 'a1']);
    // The owner IS the bearer (rev, H4h-1 H1): the page decides "is this mine" by this phone.
    expect(page.properties.map((Property p) => p.ownerPhone).toSet(), <String>{'+966552170078'});
    expect(page.properties.map((Property p) => p.status.name), <String>['pending', 'rejected', 'approved'],
        reason: 'the public reader says approved of every row; the owner\'s reader must not');
    expect(page.properties.map((Property p) => p.isActive), <bool>[true, false, false]);
    expect(page.properties[2].adLicenseExpiry, '2020-01-01');
    expect(page.properties.first.images, <String>['https://files.mokawlon.com/public/images/t2_p1.webp']);
    // A card, like a board's: its row carries no description, specs or district and one photograph, so the page it opens reads the
    // advert whole by the owner's own door instead of drawing the row (pathwalk F27, item 18).
    expect(page.properties.map((Property p) => p.isCard).toSet(), <bool>{true});
    expect(<Object?>[page.exhausted, page.cursor], <Object?>[true, null]);
  });

  test('one of mine, whole: each photograph\'s upload beside its address, null where the migration left an address alone; not mine is null', () async {
    final _Server s = _Server();
    final Property whole = (await s.api().fetchMineDetail(_id, phone: '+966552170078'))!;
    expect(whole.ownerPhone, '+966552170078', reason: 'an owner row left the owner empty — the advertiser is a stranger on their own page');
    expect(whole.isCard, isFalse, reason: 'the advert whole is not read again');
    expect(s.requests.last.url.path, '/api/v1/me/properties/$_id');
    expect(<Object?>[whole.status.name, whole.isActive, whole.lat, whole.lng], <Object?>['rejected', false, 24.7136, 46.6753]);
    expect(whole.images.length, 3);
    expect(whole.uploadIds, <String?>[_u1, _u2, null]);
    expect(await _Server().api().fetchMineDetail('01a0c1d2-0000-7000-8000-0000000000ff', phone: '+966552170078'), isNull);
  });

  test('THE ROUND TRIP: every draft field non-default, through the detail and back through the translation, with nothing lost', () async {
    final Map<String, dynamic> sent = _detail()..['photos'] = (_detail()['photos'] as List).sublist(0, 2);
    final _Server s = _Server();
    // The detail as served, minus the migrated photo (an edit has to upload that one again).
    final Property whole = Property.fromJson(
      propertyJsonFromMine(<String, dynamic>{...sent, 'images': <String>['https://files.mokawlon.com/public/images/t2_a.webp', 'https://files.mokawlon.com/public/images/t2_b.webp']}, PlaceNames.fromJson(_places), detail: true, phone: '+966552170078'),
      id: _id, uploadIds: const <String?>[_u1, _u2]);
    final Map<String, dynamic> body = propertyDraftToApi(whole, PlaceNames.fromJson(_places));
    final Map<String, Object?> lost = <String, Object?>{};
    for (final String k in body.keys) {
      final Object? expected = k == 'uploadIds' ? <String>[_u1, _u2] : sent[k];
      if (jsonEncode(body[k]) != jsonEncode(expected)) lost[k] = <String, Object?>{'sent': expected, 'back': body[k]};
    }
    expect(lost, isEmpty, reason: 'a field the owner reader dropped becomes a default and is written back on every edit');
    // 24 since 0484: adLicenceCheckId, which no read carries back (a check is named once, by the send that makes it).
    expect(body.keys.length, 24, reason: 'DRAFT_BODY\'s keys, every one compared');
    s.requests.clear();
  });

  test("THE RUN'S END (R22-RN-3): «عقاراتي» reads the wire's UTC instant as the device's local stamp, as «إعلاناتي» does, so a "
      'run that ended a minute ago reads ended — compared as it came, its "T" sorted after the local now\'s " ", the hours were '
      "UTC's, and an ended run read as going until the day was out", () async {
    Future<Property> ending(Object? end) async {
      final _Server s = _Server()..cards = <Map<String, dynamic>>[_card(id: 'a1', status: 'approved', end: end)];
      return (await s.api().fetchByOwner('+966552170078')).properties.single;
    }

    final DateTime minuteAgo = DateTime.now().subtract(const Duration(minutes: 1));
    final Property ended = await ending(minuteAgo.toUtc().toIso8601String());
    expect(<Object?>[ended.expiresAt, ended.isExpired, ended.isLive], <Object?>[minuteAgo.toString(), true, false]);
    final DateTime hourOn = DateTime.now().add(const Duration(hours: 1));
    final Property going = await ending(hourOn.toUtc().toIso8601String());
    expect(<Object?>[going.expiresAt, going.isExpired, going.isLive], <Object?>[hourOn.toString(), false, true]);
    expect(<Object?>[(await ending(null)).expiresAt, (await ending('soon')).expiresAt], <Object?>['', 'soon'],
        reason: 'none never ends; one that does not parse is kept as it came, as the model keeps a stored one');
  });

  testWidgets("THE RUN'S END, DRAWN (R22-RN-3): the pill of «عقاراتي» says «منتهي الصلاحية» of a run that ended a minute ago, "
      'and «منشور» of one ending in an hour', (WidgetTester tester) async {
    Property mine(DateTime end) => Property.fromJson(
        propertyJsonFromMine(_card(id: 'a1', status: 'approved', end: end.toUtc().toIso8601String()), PlaceNames.fromJson(_places),
            phone: '+966552170078'),
        id: 'a1');
    Future<void> pill(Property p) => tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (_, __) => MaterialApp(home: Scaffold(body: PropertyStatusPill(property: p))),
        ));

    await pill(mine(DateTime.now().subtract(const Duration(minutes: 1))));
    expect(<int>[find.text('منتهي الصلاحية').evaluate().length, find.text('منشور').evaluate().length], <int>[1, 0]);
    await pill(mine(DateTime.now().add(const Duration(hours: 1))));
    expect(<int>[find.text('منتهي الصلاحية').evaluate().length, find.text('منشور').evaluate().length], <int>[0, 1]);
  });

  test("0484: the owner's row reads its publisher checks from `checks`; a row without them reads none, and the public "
      "detail's marks are read where they stand", () {
    Property mine(Map<String, dynamic> extra) => Property.fromJson(
        propertyJsonFromMine(<String, dynamic>{..._card(id: 'a1'), ...extra}, PlaceNames.fromJson(_places), phone: '+966552170078'),
        id: 'a1');
    final Property hidden = mine(<String, dynamic>{
      'checks': <String, dynamic>{'adLicenceChecked': true, 'falVerified': false, 'nafathVerified': true, 'falHidden': true},
      'extraLicenseNumber': '9900011',
    });
    expect(<bool>[hidden.adLicenceChecked, hidden.falVerified, hidden.falHidden, hidden.extraLicensed],
        <bool>[true, false, true, true]);
    final Property plain = mine(const <String, dynamic>{});
    expect(<bool>[plain.adLicenceChecked, plain.falVerified, plain.falHidden, plain.extraLicensed],
        <bool>[false, false, false, false]);
    final Property public = Property.fromJson(
        propertyJsonFromApi(<String, dynamic>{..._card(id: 'a2'), 'adLicenceChecked': true, 'falVerified': true, 'extraLicensed': true,
            'falLicenseNumber': ''}, PlaceNames.fromJson(_places), detail: true),
        id: 'a2');
    expect(<Object?>[public.adLicenceChecked, public.falVerified, public.extraLicensed, public.falLicenseNumber, public.falHidden],
        <Object?>[true, true, true, '', false]);
  });

  test('PAGES (G12, MINE-CURSOR): the first read sends no cursor; the next sends the first page\'s nextCursor as it came; a null nextCursor is the end', () async {
    final _Server s = _Server()
      ..cards = <Map<String, dynamic>>[_card(id: 'n1')]
      ..next = 'k1|opaque/+=';
    final PropertiesPage first = await s.api().fetchByOwner('+966552170078');
    expect(<Object?>[first.properties.single.id, first.exhausted, first.cursor?.token], <Object?>['n1', false, 'k1|opaque/+=']);
    s
      ..cards = <Map<String, dynamic>>[_card(id: 'n2')]
      ..next = null;
    final PropertiesPage second = await s.api().fetchByOwner('+966552170078', startAfter: first.cursor);
    expect(<Object?>[second.properties.single.id, second.exhausted, second.cursor], <Object?>['n2', true, null]);
    final List<http.Request> reads = s.requests.where((http.Request r) => r.url.path.endsWith('/me/properties')).toList();
    expect(reads.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'k1|opaque/+='],
        reason: 'a list\'s cursor goes back to it verbatim: another list\'s, or one rebuilt, is 400 bad_cursor');
    expect(reads.map((http.Request r) => r.url.queryParameters['limit']).toSet(), <String>{'50'});
  });

  test('«عقاراتي»\'s chips: deal=closed / deal=open on every page of the chip, cursor beside it; «الكل» sends no deal at all', () async {
    final _Server s = _Server()
      ..cards = <Map<String, dynamic>>[_card(id: 'n1')]
      ..next = 'k1';
    final PropertiesPage first = await s.api().fetchByOwner('+966552170078', deal: kMineDealClosed);
    s.next = null;
    await s.api().fetchByOwner('+966552170078', startAfter: first.cursor, deal: kMineDealClosed);
    await s.api().fetchByOwner('+966552170078', deal: kMineDealOpen);
    await s.api().fetchByOwner('+966552170078');
    final List<http.Request> reads = s.requests.where((http.Request r) => r.url.path.endsWith('/me/properties')).toList();
    expect(reads.map((http.Request r) => r.url.queryParameters['deal']).toList(), <String?>['closed', 'closed', 'open', null]);
    expect(reads.map((http.Request r) => r.url.queryParameters['cursor']).toList(), <String?>[null, 'k1', null, null]);
  });
}
