// A seller's listing written through the API (H4d): the draft translated to what H4/H5 take, the
// photographs as the uploads behind them, and what is refused before a byte is sent.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/listing_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001', _u2 = '01a0c1d2-0000-7000-8000-000000000002';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contactLocal = '0552170078', _contactE164 = '+966552170078';
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[
    <String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false},
    <String, dynamic>{'id': 8, 'name': 'جدة', 'regionId': 2, 'isRegion': false},
  ],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'العليا'}],
};

PlaceNames _names() => PlaceNames.fromJson(_places);

/// The draft a form builds, with the fields the translation has to carry — every one set to
/// something the wire must keep or change on purpose.
Listing _draft({
  List<String> images = const <String>['https://files.mokawlon.com/public/images/t2_a.webp', 'https://files.mokawlon.com/public/images/t2_b.webp'],
  List<String?> uploadIds = const <String?>[_u1, _u2],
  String contactPhone = _contactLocal,
  String city = 'الرياض',
  String district = 'العليا',
  num price = 100,
  String id = '',
}) =>
    Listing.fromJson(<String, dynamic>{
      'ownerPhone': _contactE164, 'ownerName': 'مورد', 'ownerImageUrl': '',
      'contactPhone': contactPhone,
      'title': 'أسمنت مقاوم للبيع', 'description': 'خمسون كيسًا بحالة ممتازة',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new',
      'brand': 'اليمامة', 'model': 'مقاوم', 'quantity': 50, 'unit': 'كيس', 'minOrder': 5,
      'price': price, 'priceUnit': 'perUnit', 'priceNegotiable': true, 'priceText': '', 'vatIncluded': false,
      'city': city, 'district': district, 'placeTags': <String>[city], 'locationUrl': '',
      'deliveryScope': 'city', 'deliveryAvailable': true,
      'images': images, 'specs': <String, dynamic>{'brandOrigin': 'محلي'},
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id, uploadIds: uploadIds);

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];

  ListingsWritesApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        return handler(req);
      }),
    );
    return ListingsWritesApi(client, PlacesApi(client));
  }

  Iterable<http.Request> get writes => requests.where((http.Request r) => !r.url.path.endsWith('/places'));
}

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  test('the draft becomes the body H4 takes — the inverse of listingJsonFromApi, one table', () {
    final Map<String, dynamic> body = listingDraftToApi(_draft(), _names());
    expect(body, <String, dynamic>{
      'title': 'أسمنت مقاوم للبيع', 'description': 'خمسون كيسًا بحالة ممتازة',
      'categoryKey': 'cement', 'offerType': 'sale',
      'contactPhone': _contactE164,          // the typed 05… as E.164
      'condition': 'isNew',                   // the enum's NAME — the server's word, not Firestore's "new"
      'brand': 'اليمامة', 'model': 'مقاوم', 'quantity': 50, 'unitKey': 'كيس', 'unitRaw': null, 'minOrder': 5,
      'price': 100, 'priceUnit': 'perUnit', 'priceNegotiable': true, 'priceText': '', 'vatIncluded': false,
      'cityId': 7, 'districtId': 3,           // names → the catalogue's ids
      'locationUrl': '', 'deliveryScope': 'city',
      'specs': <String, dynamic>{'brandOrigin': 'محلي'},
      'uploadIds': <String>[_u1, _u2],       // the uploads, never the addresses
    });
  });

  test('what has no value on the wire is null, not a stand-in: price 0 is unpriced, an unknown place is no id, an empty contact is none', () {
    final Map<String, dynamic> body = listingDraftToApi(
        _draft(price: 0, city: 'مدينة لا يعرفها الفهرس', district: 'حي', contactPhone: '  '), _names());
    expect(<Object?>[body['price'], body['cityId'], body['districtId'], body['contactPhone']], <Object?>[null, null, null, null]);
    // No district at all is none on the wire.
    expect(listingDraftToApi(_draft(district: ''), _names())['districtId'], isNull);
  });

  test('a known city with a district the catalogue does not hold for it is refused, never sent as none — the form says '
      'the site\'s «اختر حيًا من أحياء …» (main2\'s parity sweep, rule 3)', () {
    expect(() => listingDraftToApi(_draft(district: 'حي غير مفهرس'), _names()), _code('unknown_district'));
    expect(listingDraftToApi(_draft(), _names())['districtId'], isNotNull, reason: 'the city\'s own district goes by its id');
  });

  test('refused before anything is sent: a photograph with no upload behind it, and a contact that is no phone', () {
    // A migrated listing's address, or a Firebase-era draft: images without uploads.
    expect(() => listingDraftToApi(_draft(uploadIds: const <String?>[_u1, null]), _names()), _code('photo_not_uploaded'));
    expect(() => listingDraftToApi(_draft(uploadIds: const <String?>[_u1]), _names()), _code('photo_not_uploaded'));
    expect(() => listingDraftToApi(_draft(contactPhone: 'اتصل بي'), _names()), _code('invalid_phone'));
    // A wanted listing: no pictures, no uploads, and that is fine.
    expect(listingDraftToApi(_draft(images: const <String>[], uploadIds: const <String?>[]), _names())['uploadIds'], isEmpty);
  });

  test('a contact number in any shape a seller types, or none', () {
    expect(contactPhoneE164('0552170078'), _contactE164);
    expect(contactPhoneE164('٠٥٥٢١٧٠٠٧٨'), _contactE164, reason: 'Arabic-Indic digits');
    expect(contactPhoneE164('055 217 0078'), _contactE164);
    expect(contactPhoneE164('552170078'), _contactE164);
    expect(contactPhoneE164('00966552170078'), _contactE164);
    expect(contactPhoneE164('966552170078'), _contactE164);
    expect(contactPhoneE164('+966552170078'), _contactE164);
    expect(contactPhoneE164(''), isNull);
    expect(contactPhoneE164('اتصل بي'), isNull);
    expect(contactPhoneE164('12345'), isNull, reason: 'six digits is the column\'s floor');
  });

  test('publish: POST /listings as the signed-in seller, the body the translation made, the id back', () async {
    final _Server s = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'id': 'L1', 'slug': 'asmnt-abc123', 'status': 'pending'}), 200, headers: _json));
    final String id = await s.api().publish(_draft());
    expect(id, 'L1');
    final http.Request post = s.writes.single;
    expect(<Object?>[post.method, post.url.path], <Object?>['POST', '/api/v1/listings']);
    expect(post.headers['authorization'], 'Bearer acc');
    expect((jsonDecode(post.body) as Map<String, dynamic>)['uploadIds'], <String>[_u1, _u2]);
    expect((jsonDecode(post.body) as Map<String, dynamic>)['cityId'], 7);
  });

  test('an edit: PUT /listings/:id with the same body', () async {
    final _Server s = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'id': 'L9', 'status': 'pending'}), 200, headers: _json));
    await s.api().updateContent(_draft(id: 'L9'));
    final http.Request put = s.writes.single;
    expect(<Object?>[put.method, put.url.path], <Object?>['PUT', '/api/v1/listings/L9']);
    expect((jsonDecode(put.body) as Map<String, dynamic>)['title'], 'أسمنت مقاوم للبيع');
  });

  test('the server\'s refusal reaches the caller with its reason — the eleventh listing waiting', () async {
    final _Server s = _Server((http.Request req) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'conflict', 'reason': 'too_many_pending'}}),
        409, headers: _json));
    await expectLater(
        s.api().publish(_draft()),
        throwsA(isA<ApiException>()
            .having((ApiException e) => e.status, 'status', 409)
            .having((ApiException e) => e.code, 'code', 'conflict')
            .having((ApiException e) => e.extra['reason'], 'reason', 'too_many_pending')));
  });

  test('a store that refuses before sending sent nothing: the catalogue was read, the write was not made', () async {
    final _Server s = _Server((http.Request req) => http.Response('', 500));
    await expectLater(s.api().publish(_draft(uploadIds: const <String?>[null, null])), _code('photo_not_uploaded'));
    expect(s.writes, isEmpty);
  });

  test('H6 (H4h-1): PATCH /listings/:id/availability with only what changed; nothing to say sends nothing', () async {
    final _Server s = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'isActive': true, 'dealStatus': 'sold'}), 200, headers: _json));
    await s.api().setAvailability('L9', dealStatus: ListingDealStatus.sold);
    final http.Request patch = s.writes.single;
    expect(<Object?>[patch.method, patch.url.path, patch.headers['authorization']],
        <Object?>['PATCH', '/api/v1/listings/L9/availability', 'Bearer acc']);
    expect(jsonDecode(patch.body), <String, dynamic>{'dealStatus': 'sold'});
    await s.api().setAvailability('L9', isActive: false);
    expect(jsonDecode(s.writes.last.body), <String, dynamic>{'isActive': false});
    await s.api().setAvailability('L9');
    expect(s.writes.length, 2, reason: 'an empty change was sent — the route refuses an empty body');
  });

  test('H7 (H4h-1): DELETE /listings/:id with no body, 204 is the success; not mine is not_found', () async {
    final _Server s = _Server((http.Request req) => http.Response('', 204));
    await s.api().remove('L9');
    final http.Request del = s.writes.single;
    expect(<Object?>[del.method, del.url.path, del.body, del.headers['authorization']],
        <Object?>['DELETE', '/api/v1/listings/L9', '', 'Bearer acc']);
    final _Server r = _Server((http.Request req) =>
        http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json));
    await expectLater(r.api().remove('L9'), _code('not_found'));
  });

  test('AN EDIT KEEPS WHAT THE MIGRATION CARRIED OVER (H4i): PUT sends `photos` in the form\'s order — each its upload, or kept by its address — and never `uploadIds`; a create with the same photographs is refused before a byte', () async {
    const String old = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fold-1';
    const String b = 'https://files.mokawlon.com/public/images/t2_b.webp';
    final _Server s = _Server((http.Request req) => http.Response(jsonEncode(<String, dynamic>{'id': 'L9', 'status': 'pending'}), 200, headers: _json));
    await s.api().updateContent(_draft(id: 'L9', images: const <String>[old, b], uploadIds: const <String?>[null, _u2]));
    final Map<String, dynamic> body = jsonDecode(s.writes.single.body) as Map<String, dynamic>;
    expect(body['photos'], <Object>[<String, String>{'keep': old}, <String, String>{'uploadId': _u2}]);
    expect(body.containsKey('uploadIds'), isFalse, reason: 'the route takes a gallery exactly one way');
    // Every photograph with an upload goes by its upload, in order, through the same field.
    await s.api().updateContent(_draft(id: 'L9'));
    expect((jsonDecode(s.writes.last.body) as Map<String, dynamic>)['photos'], <Object>[<String, String>{'uploadId': _u1}, <String, String>{'uploadId': _u2}]);
    // A listing read with no uploads at all (Firestore's) keeps every photograph by its address.
    await s.api().updateContent(_draft(id: 'L9', images: const <String>[old, b], uploadIds: const <String?>[]));
    expect((jsonDecode(s.writes.last.body) as Map<String, dynamic>)['photos'], <Object>[<String, String>{'keep': old}, <String, String>{'keep': b}]);
    // A create holds nothing to keep: refused before anything is sent.
    final _Server c = _Server((http.Request req) => http.Response('{}', 500, headers: _json));
    await expectLater(c.api().publish(_draft(images: const <String>[old, b], uploadIds: const <String?>[null, _u2])), _code('photo_not_uploaded'));
    expect(c.writes, isEmpty);
  });

  // R22-W13-1: H5 answers {id, status}, and since 0347 an edit that changed nothing keeps the status it had. The
  // store answers it, so the page can say so; a status this build does not know reads as pending, never approved.
  // (Through [_answered], so this file compiles on a lib whose edit answered nothing — there it reads null.)
  test('THE EDIT\'S ANSWER: the status H5 left the listing in — kept when nothing changed, pending when anything did', () async {
    final List<Object?> got = <Object?>[];
    for (final String status in <String>['approved', 'rejected', 'pending', 'zz_new_status']) {
      final _Server s = _Server((http.Request req) =>
          http.Response(jsonEncode(<String, dynamic>{'id': 'L9', 'status': status}), 200, headers: _json));
      got.add(await _answered(s.api().updateContent(_draft(id: 'L9'))));
    }
    expect(got, <Object?>[ListingStatus.approved, ListingStatus.rejected, ListingStatus.pending, ListingStatus.pending]);
  });
}

/// What an edit answered, read as an object.
Future<Object?> _answered(Future<Object?> answer) => answer;
