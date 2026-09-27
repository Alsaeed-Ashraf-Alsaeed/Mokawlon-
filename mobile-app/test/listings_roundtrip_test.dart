// THE ROUND TRIP for a listing (H4d-2 follow-up, mokawlon-c8's check): a MyListingDetail with EVERY
// draft field at a non-default value, read as the owner reads it, then translated back as an edit
// sends it — each of DRAFT_BODY's keys compared, the disagreement set asserted empty. A field the
// owner reader dropped would become a model default and be written back on every edit, silently.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/models/listing_model.dart';

const String _u1 = '01a0c1d2-0000-7000-8000-000000000001', _u2 = '01a0c1d2-0000-7000-8000-000000000002';

final PlaceNames _names = PlaceNames.fromJson(<String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'العليا'}],
});

/// Every draft field, non-default — the words the server would answer with.
const Map<String, dynamic> _detail = <String, dynamic>{
  'id': '01a0c1d2-0000-7000-8000-00000000aaaa', 'slug': 's', 'status': 'approved', 'reviewNote': '', 'dealStatus': 'reserved',
  'isActive': true, 'ownerVisible': true, 'postedAt': '2026-09-24T10:00:00.000Z', 'expiresAt': null,
  'title': 'أسمنت مقاوم للبيع', 'description': 'خمسون كيساً بحالة ممتازة', 'categoryKey': 'cement',
  'offerType': 'clearance', 'offerGroup': 'sale', 'contactPhone': '+966552170078', 'condition': 'likeNew',
  'brand': 'اليمامة', 'model': 'مقاوم', 'quantity': 50, 'minOrder': 5, 'unitKey': 'كيس', 'unitRaw': null,
  'price': 123.5, 'priceUnit': 'perDay', 'priceNegotiable': true, 'vatIncluded': true, 'priceText': 'شامل التوصيل',
  'cityId': 7, 'districtId': 3, 'locationUrl': 'https://maps.google.com/?q=1,2', 'deliveryScope': 'region',
  'specs': <String, dynamic>{'brandOrigin': 'محلي', 'grade': 'A'},
  'photos': <Map<String, dynamic>>[
    <String, dynamic>{'uploadId': _u1, 'url': 'https://files.mokawlon.com/public/images/t2_a.webp'},
    <String, dynamic>{'uploadId': _u2, 'url': 'https://files.mokawlon.com/public/images/t2_b.webp'},
  ],
};

void main() {
  test('every draft field survives the owner read and the edit translation — the disagreement set is empty', () {
    final Listing whole = Listing.fromJson(
      listingJsonFromMine(<String, dynamic>{..._detail, 'images': <String>['https://files.mokawlon.com/public/images/t2_a.webp', 'https://files.mokawlon.com/public/images/t2_b.webp']}, _names, phone: '+966552170078'),
      id: _detail['id'] as String, uploadIds: const <String?>[_u1, _u2]);
    final Map<String, dynamic> body = listingDraftToApi(whole, _names);
    final Map<String, Object?> lost = <String, Object?>{};
    for (final String k in body.keys) {
      final Object? expected = k == 'uploadIds' ? <String>[_u1, _u2] : _detail[k];
      if (jsonEncode(body[k]) != jsonEncode(expected)) lost[k] = <String, Object?>{'sent': expected, 'back': body[k]};
    }
    expect(lost, isEmpty, reason: 'a field dropped on the way in is a default written back on every edit');
    expect(body.keys.length, 23, reason: 'DRAFT_BODY\'s keys, every one compared');
  });
}
