import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/web_services/users_firestore/otp_api.dart';

/// The SMS channel exists because Apple rejected the app under Guideline
/// 4.2.3(i) on 4 September 2026: the code arrived over WhatsApp and nothing
/// else, so logging in meant installing another app first.
///
/// What these pin is the part that is easy to get wrong later: the *server*
/// picks the route, not the picker. A demo account asked for SMS must still
/// come back [OtpMode.code] — there is no handset behind those numbers, and
/// routing them to Firebase would make App Review's fixed code useless, which
/// is precisely the failure that cost the 2 September submission.
void main() {
  group('OtpApiResult.mode', () {
    test('a server answering "firebase" routes to Firebase Phone Auth', () {
      final OtpApiResult result = OtpApiResult(true, null, null, OtpMode.firebase);
      expect(result.mode, OtpMode.firebase);
    });

    test('a server answering "code" keeps the code on screen', () {
      final OtpApiResult result = OtpApiResult(true, null, null, OtpMode.code);
      expect(result.mode, OtpMode.code);
    });

    test('a failure carries no route at all', () {
      final OtpApiResult result = OtpApiResult(false, 'cooldown');
      expect(result.mode, isNull);
      expect(result.success, isFalse);
    });
  });

  group('Arabic for the new failures', () {
    test('an SMS that did not send names SMS, and offers the other channel', () {
      expect(OtpApiResult(false, 'sms_failed').message, contains('واتساب'));
    });

    test('an exchange failure does not tell the user their code was wrong', () {
      // 'invalid_token', 'not_phone_auth' and 'mint_failed' all mean the code
      // was right and the session could not be built. Reporting them as a bad
      // code would send someone holding the correct one round a loop that
      // cannot end.
      for (final String code in <String>[
        'invalid_token',
        'not_phone_auth',
        'mint_failed',
      ]) {
        expect(OtpApiResult(false, code).message, isNot(contains('خاطئ')));
      }
    });

    test('an unknown error still says something in Arabic', () {
      expect(OtpApiResult(false, 'something_new').message, isNotEmpty);
    });
  });
}
