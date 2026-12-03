// H4i-2: an edit keeps the photographs the migration carried over — the app half. The owner
// readers show a migrated address the row holds twice ONCE, because the server keeps an address
// once (a list naming one keep twice is refused), so the edit form shows exactly what a save
// keeps; and the two helpers every board's write shares — an edit's gallery as `{uploadId}` or
// `{keep}`, a create's as uploads or a refusal before a byte.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001', _u2 = '01a0c1d2-0000-7000-8000-000000000002';
const String _id = '01a0c1d2-0000-7000-8000-00000000aaaa';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552170078';
const String _a = 'https://files.mokawlon.com/public/images/t2_a.webp';
const String _old = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fold-1';
const String _other = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fold-2';
Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'العليا'}],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 9, 'label': 'كهرباء'}],
};

/// A migrated row's gallery as an owner read answers it: an upload, the SAME migrated address
/// twice, and another address.
const List<Map<String, dynamic>> _twice = <Map<String, dynamic>>[
  <String, dynamic>{'uploadId': _u1, 'url': _a},
  <String, dynamic>{'uploadId': null, 'url': _old},
  <String, dynamic>{'uploadId': null, 'url': _old},
  <String, dynamic>{'uploadId': null, 'url': _other},
];

const Map<String, dynamic> _listing = <String, dynamic>{
  'id': _id, 'slug': 's-l', 'title': 'أسمنت للبيع', 'categoryKey': 'cement', 'offerType': 'sale', 'offerGroup': 'sale',
  'price': 100, 'priceText': '', 'status': 'approved', 'reviewNote': '', 'dealStatus': 'available', 'isActive': true,
  'ownerVisible': true, 'postedAt': '2026-09-24T10:00:00.000Z', 'expiresAt': null, 'description': 'خمسون كيساً',
  'contactPhone': null, 'condition': null, 'brand': '', 'model': '', 'quantity': 50, 'minOrder': 0, 'unitKey': null,
  'unitRaw': null, 'priceUnit': null, 'priceNegotiable': false, 'vatIncluded': false, 'cityId': 7, 'districtId': null,
  'locationUrl': '', 'deliveryScope': null, 'specs': <String, dynamic>{}, 'photos': _twice,
};
const Map<String, dynamic> _property = <String, dynamic>{
  'id': _id, 'slug': 's-p', 'title': 'فيلا للبيع', 'propertyType': 'villa', 'offerType': 'sale', 'offerGroup': 'sale',
  'price': 1800000, 'status': 'approved', 'reviewNote': '', 'dealStatus': 'available', 'isActive': true, 'ownerVisible': true,
  'adLicenseNumber': '7000012345', 'adLicenseExpiry': '2027-09-24', 'licenceLapsed': false,
  'postedAt': '2026-09-24T10:00:00.000Z', 'expiresAt': null, 'advertiserRole': 'owner', 'description': 'أربع غرف',
  'contactPhone': null, 'cityId': 7, 'districtId': null, 'lat': null, 'lng': null, 'locationUrl': '', 'nationalAddress': '',
  'area': 400, 'priceNegotiable': false, 'falLicenseNumber': '', 'extraLicenseNumber': '', 'hasDisputes': false,
  'rightsNotes': '', 'specs': <String, dynamic>{}, 'photos': _twice,
};
const Map<String, dynamic> _ad = <String, dynamic>{
  'id': _id, 'slug': 's-a', 'title': 'مؤسسة الإنشاءات', 'details': 'خدمات', 'kind': 'offering', 'priceText': '١٢٥٠ ريال',
  'price': 1250, 'status': 'approved', 'reviewNote': '', 'isActive': true, 'ownerVisible': true, 'cityId': 7,
  'tradeIds': <int>[3], 'contactPhone': null, 'photos': _twice, 'postedAt': '2026-09-24T10:00:00.000Z', 'expiresAt': null,
};

ApiClient _client(Map<String, dynamic> detail) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        final String p = req.url.path;
        if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (p.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        if (p.endsWith('/$_id')) return http.Response(jsonEncode(detail), 200, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
      }),
    );

Matcher _code(String c) => throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', c));

void main() {
  test('A MIGRATED ADDRESS THE ROW HOLDS TWICE IS ONE PHOTOGRAPH in the edit form, on the three boards — the first kept, every upload kept, the order kept', () async {
    ApiClient c = _client(_listing);
    final Listing listing = (await ListingsOwnerApi(c, PlacesApi(c)).fetchMineDetail(_id, phone: _phone))!;
    c = _client(_property);
    final Property property = (await PropertiesOwnerApi(c, PlacesApi(c)).fetchMineDetail(_id, phone: _phone))!;
    c = _client(_ad);
    final SponsoredAd ad = (await SponsoredAdsOwnerApi(c, PlacesApi(c), TradesApi(c)).fetchMineDetail(_id, phone: _phone))!;
    for (final (String board, List<String> images, List<String?> uploadIds) in <(String, List<String>, List<String?>)>[
      ('listing', listing.images, listing.uploadIds),
      ('property', property.images, property.uploadIds),
      ('ad', ad.images, ad.uploadIds),
    ]) {
      expect(images, <String>[_a, _old, _other], reason: '$board: the repeat was not dropped, or something else was');
      expect(uploadIds, <String?>[_u1, null, null], reason: '$board: the uploads no longer line up with the photographs');
    }
    // AND THE SAVE IT BUILDS IS ONE THE SERVER TAKES: no keep named twice (the route's uniqueItems).
    final Map<String, dynamic> body = listingDraftToApi(listing, PlaceNames.fromJson(_places), edit: true);
    expect(body['photos'], <Object>[<String, String>{'uploadId': _u1}, <String, String>{'keep': _old}, <String, String>{'keep': _other}]);
  });

  test('a project: one address across BOTH galleries is a repeat too — the site keeps it, the inspiration gallery drops it', () {
    final AskedService whole = AskedService.fromJson(requestJsonFromMine(<String, dynamic>{
      'id': _id, 'slug': 's-r', 'details': 'بناء ملحق خارجي من غرفتين ودورة مياه', 'status': 'open', 'reviewNote': '',
      'cityId': 7, 'districtId': null, 'lat': null, 'lng': null, 'locationUrl': '', 'projectTypeKey': null,
      'contractScope': null, 'budgetMin': 0, 'budgetMax': 0, 'isUrgent': false, 'applicationsCount': 0, 'tradeIds': <int>[3],
      'specs': <String, dynamic>{}, 'postedAt': '2026-09-24T10:00:00.000Z',
      'sitePhotos': <Map<String, dynamic>>[
        <String, dynamic>{'uploadId': _u1, 'url': _a}, <String, dynamic>{'uploadId': null, 'url': _old}, <String, dynamic>{'uploadId': null, 'url': _old},
      ],
      'inspirationPhotos': <Map<String, dynamic>>[
        <String, dynamic>{'uploadId': null, 'url': _old}, <String, dynamic>{'uploadId': _u2, 'url': _a}, <String, dynamic>{'uploadId': null, 'url': _other},
      ],
    }, PlaceNames.fromJson(_places), TradeNames.fromJson(_trades), phone: _phone));
    expect(<Object>[whole.images, whole.siteUploadIds], <Object>[<String>[_a, _old], <String?>[_u1, null]]);
    // The inspiration gallery loses the site's address; an UPLOAD sharing a URL is still its own photograph.
    expect(<Object>[whole.inspirationImages, whole.inspirationUploadIds], <Object>[<String>[_a, _other], <String?>[_u2, null]]);
  });

  test('dropRepeatedAddresses: the first of each address, every upload, in order; a shared set carries across lists', () {
    List<String> urls(List<PickedPhoto> l) => l.map((PickedPhoto p) => '${p.uploadId ?? '-'}@${p.url}').toList();
    List<PickedPhoto> drop(List<PickedPhoto> l, [Set<String>? seen]) =>
        dropRepeatedAddresses(l, url: (PickedPhoto p) => p.url, uploadId: (PickedPhoto p) => p.uploadId, seen: seen);
    expect(urls(drop(const <PickedPhoto>[
      PickedPhoto(url: _old), PickedPhoto(url: _a, uploadId: _u1), PickedPhoto(url: _old), PickedPhoto(url: _a, uploadId: _u2), PickedPhoto(url: _other),
    ])), <String>['-@$_old', '$_u1@$_a', '$_u2@$_a', '-@$_other']);
    final Set<String> seen = <String>{};
    drop(const <PickedPhoto>[PickedPhoto(url: _old)], seen);
    expect(urls(drop(const <PickedPhoto>[PickedPhoto(url: _old), PickedPhoto(url: _other)], seen)), <String>['-@$_other']);
    expect(drop(const <PickedPhoto>[]), isEmpty);
  });

  test('an EDIT\'s gallery keeps an address where there is no upload; a CREATE\'s refuses one before a byte', () {
    expect(editPhotosToApi(<String>[_old, _a], <String?>[null, _u1]),
        <Map<String, String>>[<String, String>{'keep': _old}, <String, String>{'uploadId': _u1}]);
    expect(editPhotosToApi(<String>[_a, _old], <String?>[_u1]),
        <Map<String, String>>[<String, String>{'uploadId': _u1}, <String, String>{'keep': _old}], reason: 'a shorter list: no upload for the rest');
    expect(editPhotosToApi(<String>[_old], <String?>['']), <Map<String, String>>[<String, String>{'keep': _old}], reason: 'an empty id is none');
    expect(editPhotosToApi(const <String>[], const <String?>[]), isEmpty);
    expect(createUploadsToApi(<String>[_a], <String?>[_u1]), <String>[_u1]);
    expect(() => createUploadsToApi(<String>[_old], <String?>[null]), _code('photo_not_uploaded'));
    expect(() => createUploadsToApi(<String>[_a, _old], <String?>[_u1]), _code('photo_not_uploaded'));
    expect(() => createUploadsToApi(<String>[_old], <String?>['']), _code('photo_not_uploaded'));
    expect(createUploadsToApi(const <String>[], const <String?>[]), isEmpty, reason: 'a wanted listing has no pictures');
  });
}
