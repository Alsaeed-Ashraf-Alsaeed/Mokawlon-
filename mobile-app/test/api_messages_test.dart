// Every code the API can answer has an Arabic sentence, chosen by CODE and
// never by status; a conflict by its reason; a cooldown says how long; a
// code this table does not know is the generic line — and adding a code to the
// API means adding a sentence here, which this test is the reminder of.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/verification.dart';

/// The codes the API's routes answer today (auth-routes, me-routes, the listing
/// door, the shared handler). A new one on the wire joins this list AND the table.
const List<String> _wireCodes = <String>[
  'invalid_phone', 'cooldown', 'daily_limit', 'rate_limited', 'send_failed', 'channel_unavailable',
  'wrong_code', 'expired', 'no_pending_code', 'invalid_code', 'too_many_attempts', 'signup_token_invalid', 'account_unavailable',
  'unauthenticated', 'token_expired', 'token_invalid', 'session_revoked',
  'invalid', 'unknown_category', 'unknown_offer', 'offer_not_for_category', 'unknown_unit', 'unknown_city', 'unknown_photo',
  'needs_a_photo', 'too_many_photos', 'licence_expired', 'nafath_required', 'not_hired', 'already_reviewed', 'blocked',
  'validation_failed', 'bad_cursor', 'not_found', 'forbidden', 'unavailable', 'not_configured', 'internal', 'network',
];

void main() {
  test('every wire code has a non-empty Arabic sentence of its own', () {
    for (final String code in _wireCodes) {
      expect(kApiMessages[code], isNotNull, reason: 'no sentence for $code');
      expect(kApiMessages[code]!.trim(), isNotEmpty);
      expect(RegExp(r'[؀-ۿ]').hasMatch(kApiMessages[code]!), isTrue, reason: '$code is not Arabic');
    }
  });

  test('the sentence is by code, never by status: two 409s and two 401s read differently', () {
    final String a = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_registered'}));
    final String b = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_a_contractor'}));
    final String c = apiMessage(const ApiException(409, 'already_reviewed'));
    expect(<String>{a, b, c}.length, 3);
    expect(a, 'هذا الرقم مستخدم مسبقاً');
    expect(apiMessage(const ApiException(401, 'unauthenticated')), isNot(apiMessage(const ApiException(401, 'session_revoked'))));
    expect(apiMessage(const ApiException(429, 'cooldown', extra: <String, dynamic>{'retryAfterSeconds': 42})), contains('42'));
    expect(apiMessage(const ApiException(418, 'teapot')), kApiGenericMessage);
    expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'never_heard'})), kApiGenericMessage);
  });

  test('/me becomes the app\'s own model: phone, role, city name, trades as labels, availability, verification', () {
    final UserModel u = userModelFromMe(<String, dynamic>{
      'id': '01a0-me', 'slug': 'مؤسسة', 'phone': '+966552180150', 'name': 'مؤسسة', 'role': 'contractor',
      'city': <String, dynamic>{'id': 11, 'name': 'الخرج'}, 'imageUrl': 'https://files.mokawlon.com/public/images/m.webp', 'aboutMe': 'نبذة',
      'verificationStatus': 'pending', 'nafathVerified': true, 'createdAt': '2026-09-23T10:00:00.000Z',
      'contractor': <String, dynamic>{'isAvailable': false, 'hourlyRateText': '150', 'ratingCount': 2, 'ratingAvg': 4.5,
        'trades': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة', 'primary': true}, <String, dynamic>{'id': 7, 'label': 'كهرباء', 'primary': false}]},
    });
    expect(u.apiId, '01a0-me');
    expect(u.phone, '+966552180150');
    expect(u.wasCustomer, isFalse);
    expect(u.location, 'الخرج');
    expect(u.services, <String>['سباكة', 'كهرباء']);
    expect(u.isAvailable, isFalse);
    expect(u.hourlyRate, '150');
    expect(u.commulativeRating, 4.5);
    expect(u.verificationStatus, VerificationStatus.pending);
    expect(u.nafathVerified, isTrue);
    final UserModel customer = userModelFromMe(<String, dynamic>{'id': 'c', 'phone': null, 'name': 'عميل', 'role': 'customer', 'city': null, 'contractor': null});
    expect(customer.wasCustomer, isTrue);
    expect(customer.phone, '', reason: 'a null phone on the wire is the model\'s empty string');
    expect(customer.isAvailable, isTrue);
    expect(customer.services, isEmpty);
  });
}
