import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';

/// Covers the branches of [AuthCubit.resendCodeTo] that decide **not** to send.
///
/// The branch that does send calls `OtpApi.requestOtp`, a static that cannot be
/// injected, so it is deliberately out of scope here — exercising it would put
/// a real HTTP request in the unit suite, and send a real WhatsApp message.
/// What is covered is everything that runs *before* that call: the resend
/// cooldown, which returns without touching the network.
///
/// There is no longer a store-review short-circuit to cover. It used to be the
/// first branch of this method, and it was removed along with the rest of the
/// client-side bypass — a demo account is an ordinary number here now, and
/// `backend/functions/index.js` is what knows it is special.
///
/// That these tests can construct an `AuthCubit` at all is itself the point of
/// the lazy Firestore binding — this used to throw without a live Firebase.
void main() {
  late DateTime now;
  DateTime clock() => now;

  late OtpChallenge otp;
  late AuthCubit cubit;

  setUp(() {
    now = DateTime(2026, 8, 29, 12);
    otp = OtpChallenge(random: Random(1), clock: clock);
    cubit = AuthCubit(otpChallenge: otp);
  });

  tearDown(() => cubit.close());

  test('a cubit can be built without Firebase being initialised', () {
    // The regression guard for the lazy binding: `UsersFirestore` and
    // `NotificationsFirestore` used to resolve `FirebaseFirestore.instance` at
    // construction, so merely creating this object threw here.
    expect(cubit, isNotNull);
    expect(cubit.pendingPhone, isNull);
  });

  test('no number is exempt from the cooldown', () async {
    // The regression guard for removing the bypass. The demo number used to
    // return `null` here without touching the cooldown, because the reviewer
    // branch ran first; it must now be treated like every other number, or the
    // bypass has survived in a place nobody is looking at.
    otp.arm(phone: '+201555767011', code: '123456');

    expect(await cubit.resendCodeTo('+201555767011'), contains('ثانية'));
  });

  group('cooldown', () {
    test('refuses a resend while the cooldown is running', () async {
      otp.arm(phone: '+966500000001', code: '123456');

      final String? error = await cubit.resendCodeTo('+966500000001');

      expect(error, isNotNull);
      expect(error, contains('ثانية'));
    });

    test('names the number of seconds still to wait', () async {
      otp.arm(phone: '+966500000001', code: '123456');
      now = now.add(const Duration(seconds: 45));

      // 60s cooldown, 45s elapsed.
      expect(await cubit.resendCodeTo('+966500000001'), contains('15'));
    });

    test('a refused resend does not restart the cooldown', () async {
      otp.noteSent(phone: '+966500000001');
      now = now.add(const Duration(seconds: 45));

      await cubit.resendCodeTo('+966500000001');

      // The refusal must not count as a send. If it reset `lastSentAt`, every
      // early tap would push the countdown back to 60 and a user who tapped
      // twice could never get through it.
      expect(cubit.secondsUntilResend(), 15);
    });
  });

  group('delegation to the challenge', () {
    test('secondsUntilResend reflects the challenge', () {
      expect(cubit.secondsUntilResend(), 0);

      otp.arm(phone: '+966500000001', code: '123456');
      expect(cubit.secondsUntilResend(), OtpChallenge.resendCooldown.inSeconds);
    });

    test('pendingPhone reflects the challenge', () {
      otp.arm(phone: '+966500000001', code: '123456');
      expect(cubit.pendingPhone, '+966500000001');
    });

    // `verifyCode` deliberately has no test here any more. It used to delegate
    // to the local challenge, which is exactly the property that made the old
    // scheme weak: the expected answer sat in the app's memory, so a test could
    // read it and so could anyone else. It now posts to `verifyOtp`, and a unit
    // test that exercised it would be making a real HTTP request — the same
    // reason the sending branch of `resendCodeTo` is out of scope above.
  });

  group('server-issued codes', () {
    test('noteSent starts the cooldown without arming a local code', () {
      otp.noteSent(phone: '+966500000001');

      // The cooldown runs, so the resend button counts down as before.
      expect(cubit.secondsUntilResend(), OtpChallenge.resendCooldown.inSeconds);
      expect(cubit.pendingPhone, '+966500000001');

      // But nothing verifiable is held on the device. This is the whole point
      // of moving generation to the server: if `hasPendingCode` were true here,
      // some code would be sitting in memory claiming to be the right answer.
      expect(otp.hasPendingCode, isFalse);
    });

    test('noteSent clears a previously armed local code', () {
      otp.arm(phone: '+966500000001', code: '123456');
      expect(otp.hasPendingCode, isTrue);

      // Guards the upgrade path: a session that armed a code under the old
      // client-side scheme must not keep it verifiable once the server takes
      // over, or a stale code would still open the account.
      otp.noteSent(phone: '+966500000001');
      expect(otp.hasPendingCode, isFalse);
      expect(otp.verify('123456'), OtpResult.noPendingCode);
    });
  });
}
