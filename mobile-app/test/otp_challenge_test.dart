import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/auth_cubit/otp_challenge.dart';

/// These cover the rules that are the only thing standing between a phone
/// number and an account on this app: a code expires, is good exactly once,
/// dies after five wrong guesses, and cannot be re-requested on demand.
///
/// None of it had a test before, because arming a code was reachable only
/// through `AuthCubit.verifyPhoneNumber2`, which sends a WhatsApp message and
/// pushes a route. The clock is injected here so expiry and cooldown are
/// exercised without sleeping through five real minutes.
void main() {
  /// A clock the test moves by hand.
  late DateTime now;
  DateTime clock() => now;

  /// Seeded so the generated code is reproducible; `Random.secure()` is the
  /// production default and is deliberately not used here.
  OtpChallenge build({int seed = 1}) =>
      OtpChallenge(random: Random(seed), clock: clock);

  setUp(() => now = DateTime(2026, 8, 29, 12));

  group('generateCode', () {
    test('is always exactly six digits, zero padded', () {
      // A code drawn near zero must not come back as '7' — the old
      // `nextInt(10000)` could emit a single digit.
      for (int seed = 0; seed < 200; seed++) {
        final String code = OtpChallenge(random: Random(seed), clock: clock)
            .generateCode();
        expect(code.length, OtpChallenge.codeLength, reason: 'seed $seed');
        expect(RegExp(r'^[0-9]{6}$').hasMatch(code), isTrue,
            reason: 'seed $seed produced "$code"');
      }
    });

    test('does not arm the code it returns', () {
      final OtpChallenge otp = build();
      otp.generateCode();

      // Generating is not sending. Until arm() the challenge must refuse every
      // input, including the code it just produced.
      expect(otp.hasPendingCode, isFalse);
      expect(otp.verify('000000'), OtpResult.noPendingCode);
    });
  });

  group('verify', () {
    test('accepts the armed code exactly once', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      expect(otp.verify('123456'), OtpResult.success);
      // Replay must fail: the code is consumed on success.
      expect(otp.verify('123456'), OtpResult.noPendingCode);
    });

    test('rejects a wrong code without burning the challenge', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      expect(otp.verify('654321'), OtpResult.wrongCode);
      expect(otp.verify('123456'), OtpResult.success);
    });

    test('reports no pending code before anything is armed', () {
      expect(build().verify('123456'), OtpResult.noPendingCode);
    });

    test('folds Arabic-Indic digits, which Arabic keyboards emit', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      // ١٢٣٤٥٦ — the same code as an Arabic keyboard types it.
      expect(otp.verify('١٢٣٤٥٦'),
          OtpResult.success);
    });

    test('folds extended Arabic-Indic digits', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      expect(otp.verify('۱۲۳۴۵۶'),
          OtpResult.success);
    });

    test('ignores spaces and separators pasted in with the code', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      expect(otp.verify(' 123-456 '), OtpResult.success);
    });
  });

  group('expiry', () {
    test('accepts a code at the last moment of its lifetime', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      now = now.add(OtpChallenge.lifetime);
      expect(otp.verify('123456'), OtpResult.success);
    });

    test('rejects a code one second past its lifetime', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      now = now.add(OtpChallenge.lifetime + const Duration(seconds: 1));
      expect(otp.verify('123456'), OtpResult.expired);
    });

    test('an expired code is cleared, not left to be retried', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      now = now.add(const Duration(minutes: 10));
      expect(otp.verify('123456'), OtpResult.expired);
      // Second look: the code is gone rather than still expiring.
      expect(otp.verify('123456'), OtpResult.noPendingCode);
    });

    test('expiry does not consume an attempt', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');
      now = now.add(const Duration(minutes: 10));
      otp.verify('123456');

      // A fresh code after an expiry must get the full five attempts, not
      // four — an expired guess is not a wrong guess.
      otp.arm(phone: '+966500000001', code: '999999');
      for (int i = 0; i < OtpChallenge.maxAttempts - 1; i++) {
        expect(otp.verify('000000'), OtpResult.wrongCode, reason: 'guess $i');
      }
      expect(otp.verify('999999'), OtpResult.success);
    });
  });

  group('attempt cap', () {
    test('burns the code after the fifth wrong guess', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      for (int i = 0; i < OtpChallenge.maxAttempts - 1; i++) {
        expect(otp.verify('000000'), OtpResult.wrongCode, reason: 'guess $i');
      }
      expect(otp.verify('000000'), OtpResult.tooManyAttempts);
    });

    test('the correct code no longer works once the cap is hit', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      for (int i = 0; i < OtpChallenge.maxAttempts; i++) {
        otp.verify('000000');
      }
      expect(otp.verify('123456'), OtpResult.tooManyAttempts);
    });

    test('arming a new code clears the exhausted state', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');
      for (int i = 0; i < OtpChallenge.maxAttempts; i++) {
        otp.verify('000000');
      }

      // Otherwise a user who burned one code could never sign in again.
      otp.arm(phone: '+966500000001', code: '654321');
      expect(otp.verify('654321'), OtpResult.success);
    });
  });

  group('resend cooldown', () {
    test('is zero before anything has been sent', () {
      expect(build().secondsUntilResend(), 0);
    });

    test('is the full cooldown immediately after arming', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      expect(otp.secondsUntilResend(), OtpChallenge.resendCooldown.inSeconds);
    });

    test('counts down and reaches zero exactly at the cooldown', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      now = now.add(const Duration(seconds: 30));
      expect(otp.secondsUntilResend(), 30);

      now = now.add(const Duration(seconds: 30));
      expect(otp.secondsUntilResend(), 0);
    });

    test('rounds a part-second remainder up, never down to zero', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');

      // 59.5s elapsed: half a second is still left, and reporting 0 here would
      // let the UI offer a resend the rate limiter then refuses.
      now = now.add(const Duration(milliseconds: 59500));
      expect(otp.secondsUntilResend(), 1);
    });
  });

  group('pendingPhone', () {
    test('is null until a code is armed', () {
      expect(build().pendingPhone, isNull);
    });

    test('survives the code being consumed', () {
      final OtpChallenge otp = build();
      otp.arm(phone: '+966500000001', code: '123456');
      otp.verify('123456');

      // The cooldown is keyed on the number, so it has to outlive the code.
      expect(otp.pendingPhone, '+966500000001');
    });
  });

  group('hasPendingCode', () {
    test('is false before arming, true while live, false once expired', () {
      final OtpChallenge otp = build();
      expect(otp.hasPendingCode, isFalse);

      otp.arm(phone: '+966500000001', code: '123456');
      expect(otp.hasPendingCode, isTrue);

      now = now.add(OtpChallenge.lifetime + const Duration(seconds: 1));
      expect(otp.hasPendingCode, isFalse);
    });
  });
}
