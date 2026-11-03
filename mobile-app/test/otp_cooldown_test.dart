import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/auth_cubit/otp_challenge.dart';

// A spent verification must not also cost the user a minute.
//
// The API answers `expired` for a code whose verification is spent, and
// [AuthCubit] calls [OtpChallenge.clearCooldown], so the only thing that can
// help — a fresh code — is available at once instead of sixty seconds later.
// These pin the challenge's half.
void main() {
  group('clearCooldown', () {
    test('a resend is allowed immediately after the session dies', () {
      DateTime now = DateTime(2026, 9, 4, 12, 0, 0);
      final OtpChallenge otp = OtpChallenge(clock: () => now);

      otp.noteSent(phone: '+201555767011');
      expect(otp.secondsUntilResend(), greaterThan(0),
          reason: 'the ordinary cooldown still applies right after a send');

      otp.clearCooldown();
      expect(otp.secondsUntilResend(), 0,
          reason: 'a dead verification leaves nothing worth waiting for');
    });

    test('it does not forget whose code was pending', () {
      DateTime now = DateTime(2026, 9, 4, 12, 0, 0);
      final OtpChallenge otp = OtpChallenge(clock: () => now);

      otp.noteSent(phone: '+201555767011');
      otp.clearCooldown();

      // The OTP screen still has to know which number to resend to.
      expect(otp.pendingPhone, '+201555767011');
    });

    test('the ordinary cooldown is untouched when nothing has died', () {
      DateTime now = DateTime(2026, 9, 4, 12, 0, 0);
      final OtpChallenge otp = OtpChallenge(clock: () => now);

      otp.noteSent(phone: '+201555767011');
      now = now.add(const Duration(seconds: 30));
      expect(otp.secondsUntilResend(), inInclusiveRange(1, 30));

      now = now.add(const Duration(seconds: 31));
      expect(otp.secondsUntilResend(), 0);
    });
  });
}
