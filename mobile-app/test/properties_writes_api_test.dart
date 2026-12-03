// An advertiser's property written through the API (H4e-2): the draft translated to what G7/G8
// take, the photographs as the uploads behind them, and what is refused before a byte is sent.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/property_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001', _u2 = '01a0c1d2-0000-7000-8000-000000000002', _u3 = '01a0c1d2-0000-7000-8000-000000000003';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contactE164 = '+966552170078';
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'النرجس'}],
};
PlaceNames _names() => PlaceNames.fromJson(_places);

/// The draft the form builds — `adLicenseExpiry` as the form keeps it, a `DateTime.toString()`.
Property _draft({
  List<String> images = const <String>['https://files.mokawlon.com/public/images/t2_a.webp', 'https://files.mokawlon.com/public/images/t2_b.webp', 'https://files.mokawlon.com/public/images/t2_c.webp'],
  List<String?> uploadIds = const <String?>[_u1, _u2, _u3],
  String contactPhone = '0552170078',
  String expiry = '2027-09-24 00:00:00.000',
  num price = 1800000,
  String id = '',
}) =>
    Property.fromJson(<String, dynamic>{
      'ownerPhone': _contactE164, 'ownerName': 'معلن', 'ownerImageUrl': '',
      'title': 'فيلا واسعة في حي النرجس', 'description': 'أربع غرف ومجلس',
      'contactPhone': contactPhone, 'advertiserRole': 'broker', 'propertyType': 'villa', 'offerType': 'sale',
      'city': 'الرياض', 'district': 'النرجس', 'lat': 24.7136, 'lng': 46.6753,
      'locationUrl': 'https://maps.google.com/?q=24.7136,46.6753', 'nationalAddress': 'RRRD1234',
      'area': 400, 'price': price, 'priceNegotiable': true,
      'images': images, 'specs': <String, dynamic>{'rooms': 4},
      'adLicenseNumber': '7000012345', 'adLicenseExpiry': expiry, 'falLicenseNumber': '1200045678',
      'extraLicenseNumber': '', 'hasDisputes': false, 'rightsNotes': 'لا نزاعات',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id, uploadIds: uploadIds);

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  PropertiesWritesApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        return handler(req);
      }),
    );
    return PropertiesWritesApi(client, PlacesApi(client));
  }
  Iterable<http.Request> get writes => requests.where((http.Request r) => !r.url.path.endsWith('/places'));
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  test('the draft becomes the body G7 takes — the inverse of propertyJsonFromApi, one table', () {
    expect(propertyDraftToApi(_draft(), _names()), <String, dynamic>{
      'title': 'فيلا واسعة في حي النرجس', 'description': 'أربع غرف ومجلس',
      'propertyType': 'villa', 'offerType': 'sale', 'advertiserRole': 'broker',
      'contactPhone': _contactE164,
      'cityId': 7, 'districtId': 3, 'lat': 24.7136, 'lng': 46.6753,
      'locationUrl': 'https://maps.google.com/?q=24.7136,46.6753', 'nationalAddress': 'RRRD1234',
      'area': 400, 'price': 1800000, 'priceNegotiable': true,
      'adLicenseNumber': '7000012345', 'adLicenseExpiry': '2027-09-24',   // the day alone, from the form's DateTime.toString()
      'adLicenceCheckId': null,   // none made in this form: the edit's standing check, or a refusal by name (0484)
      'falLicenseNumber': '1200045678', 'extraLicenseNumber': '', 'hasDisputes': false, 'rightsNotes': 'لا نزاعات',
      'specs': <String, dynamic>{'rooms': 4},
      'uploadIds': <String>[_u1, _u2, _u3],
    });
  });

  test("0484: the send names the «تحقق الآن» that said the licence is valid, as it came", () {
    final Property checked = Property(
      id: '', title: 'فيلا واسعة في حي النرجس', ownerPhone: _contactE164, ownerName: 'معلن', date: '', propertyType: 'villa',
      city: 'الرياض', adLicenseNumber: '7000012345', adLicenceCheckId: '7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10',
      images: const <String>['https://files.mokawlon.com/public/images/t2_a.webp'], uploadIds: const <String?>[_u1]);
    final Map<String, dynamic> body = propertyDraftToApi(checked, _names());
    expect(<Object?>[body['adLicenceCheckId'], body['adLicenseExpiry']], <Object?>['7d3f0a52-8c1e-4f5b-9a77-2b1c0e4d9f10', null]);
  });

  test('what has no value is null, not a stand-in: price 0, no licence expiry, an empty contact', () {
    final Map<String, dynamic> body = propertyDraftToApi(_draft(price: 0, expiry: '', contactPhone: ''), _names());
    expect(<Object?>[body['price'], body['adLicenseExpiry'], body['contactPhone']], <Object?>[null, null, null]);
    expect(licenceDay('2027-09-24T00:00:00.000Z'), '2027-09-24');
    expect(licenceDay('2027-09-24'), '2027-09-24');
    expect(licenceDay('غير محدد'), isNull);
    expect(licenceDay('2027-13-45'), isNull, reason: 'a shape is not a date');
  });

  test('refused before anything is sent: a photograph with no upload, a contact that is no phone', () {
    expect(() => propertyDraftToApi(_draft(uploadIds: const <String?>[_u1, _u2, null]), _names()), _code('photo_not_uploaded'));
    expect(() => propertyDraftToApi(_draft(uploadIds: const <String?>[_u1]), _names()), _code('photo_not_uploaded'));
    expect(() => propertyDraftToApi(_draft(contactPhone: 'اتصل بي'), _names()), _code('invalid_phone'));
    // Wanted: no pictures, no uploads.
    expect(propertyDraftToApi(_draft(images: const <String>[], uploadIds: const <String?>[]), _names())['uploadIds'], isEmpty);
  });

  test('a district the catalogue does not hold for the city is refused, never sent as none — the form says the site\'s '
      '«اختر حياً من أحياء …» (main2\'s parity sweep, rule 3); no district is none', () {
    expect(() => propertyDraftToApi(_draft()..district = 'حي غير مفهرس', _names()), _code('unknown_district'));
    expect(propertyDraftToApi(_draft()..district = '', _names())['districtId'], isNull);
    expect(propertyDraftToApi(_draft(), _names())['districtId'], 3, reason: 'the city\'s own district goes by its id');
  });

  test('publish: POST /properties as the signed-in advertiser, the id back; an edit is PUT /properties/:id', () async {
    final _Server s = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'id': 'P1', 'slug': 'villa-abc123', 'status': 'pending'}), 200, headers: _json));
    expect(await s.api().publish(_draft()), 'P1');
    final http.Request post = s.writes.single;
    expect(<Object?>[post.method, post.url.path, post.headers['authorization']], <Object?>['POST', '/api/v1/properties', 'Bearer acc']);
    expect((jsonDecode(post.body) as Map<String, dynamic>)['adLicenseExpiry'], '2027-09-24');
    await s.api().updateContent(_draft(id: 'P9'));
    final http.Request put = s.writes.last;
    expect(<Object?>[put.method, put.url.path], <Object?>['PUT', '/api/v1/properties/P9']);
  });

  test('the server\'s licence refusal reaches the caller by its code and field', () async {
    final _Server s = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'licence_expired', 'field': 'adLicenseExpiry'}}), 422, headers: _json));
    await expectLater(s.api().publish(_draft()),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'licence_expired').having((ApiException e) => e.extra['field'], 'field', 'adLicenseExpiry')));
  });

  test('G9 (H4h-1): PATCH /properties/:id/flags with only what changed; nothing to say sends nothing; switching on under a lapsed licence is refused by the server, by name', () async {
    final _Server s = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'isActive': true, 'dealStatus': 'closed'}), 200, headers: _json));
    await s.api().setOwnerFlags(id: 'P9', dealStatus: PropertyDealStatus.closed);
    final http.Request patch = s.writes.single;
    expect(<Object?>[patch.method, patch.url.path, patch.headers['authorization']],
        <Object?>['PATCH', '/api/v1/properties/P9/flags', 'Bearer acc']);
    expect(jsonDecode(patch.body), <String, dynamic>{'dealStatus': 'closed'});
    await s.api().setOwnerFlags(id: 'P9', isActive: false);
    expect(jsonDecode(s.writes.last.body), <String, dynamic>{'isActive': false});
    await s.api().setOwnerFlags(id: 'P9');
    expect(s.writes.length, 2, reason: 'an empty change was sent — the route refuses an empty body');
    final _Server lapsed = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'licence_expired', 'field': 'adLicenseExpiry'}}), 422, headers: _json));
    await expectLater(lapsed.api().setOwnerFlags(id: 'P9', isActive: true),
        throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'licence_expired')));
  });

  test('G10 (H4h-1): DELETE /properties/:id with no body, 204 is the success; not mine is not_found', () async {
    final _Server s = _Server((http.Request req) => http.Response('', 204));
    await s.api().delete('P9');
    final http.Request del = s.writes.single;
    expect(<Object?>[del.method, del.url.path, del.body, del.headers['authorization']],
        <Object?>['DELETE', '/api/v1/properties/P9', '', 'Bearer acc']);
    final _Server r = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json));
    await expectLater(r.api().delete('P9'), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
  });

  test('AN EDIT KEEPS WHAT THE MIGRATION CARRIED OVER (H4i): PUT sends `photos` in the form\'s order — each its upload, or kept by its address — and never `uploadIds`; a create with the same photographs is refused before a byte', () async {
    const String old = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fold-1';
    const String b = 'https://files.mokawlon.com/public/images/t2_b.webp', c3 = 'https://files.mokawlon.com/public/images/t2_c.webp';
    final _Server s = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'id': 'P9', 'status': 'pending'}), 200, headers: _json));
    await s.api().updateContent(_draft(id: 'P9', images: const <String>[b, old, c3], uploadIds: const <String?>[_u2, null, _u3]));
    final Map<String, dynamic> body = jsonDecode(s.writes.single.body) as Map<String, dynamic>;
    expect(body['photos'], <Object>[<String, String>{'uploadId': _u2}, <String, String>{'keep': old}, <String, String>{'uploadId': _u3}]);
    expect(body.containsKey('uploadIds'), isFalse, reason: 'the route takes a gallery exactly one way');
    final _Server c = _Server((http.Request req) => http.Response('{}', 500, headers: _json));
    await expectLater(c.api().publish(_draft(images: const <String>[b, old, c3], uploadIds: const <String?>[_u2, null, _u3])), _code('photo_not_uploaded'));
    expect(c.writes, isEmpty);
  });

  // R22-W13-1: G8 answers {id, status}, and since 0347 an edit that changed nothing keeps the status it had. The
  // store answers it, so the page can say so; a status this build does not know reads as pending, never approved.
  // (Through [_answered], so this file compiles on a lib whose edit answered nothing — there it reads null.)
  test('THE EDIT\'S ANSWER: the status G8 left the advertisement in — kept when nothing changed, pending when anything did', () async {
    final List<Object?> got = <Object?>[];
    for (final String status in <String>['approved', 'rejected', 'pending', 'zz_new_status']) {
      final _Server s = _Server((http.Request req) =>
          http.Response(jsonEncode(<String, dynamic>{'id': 'P9', 'status': status}), 200, headers: _json));
      got.add(await _answered(s.api().updateContent(_draft(id: 'P9'))));
    }
    expect(got, <Object?>[PropertyStatus.approved, PropertyStatus.rejected, PropertyStatus.pending, PropertyStatus.pending]);
  });
}

/// What an edit answered, read as an object.
Future<Object?> _answered(Future<Object?> answer) => answer;
